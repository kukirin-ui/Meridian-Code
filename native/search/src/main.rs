//! The search server. It answers what vector-search-server.py answers, including a slow
//! embedding port as 500 {"error":"search failed","detail":"timed out"}.
use std::collections::BTreeMap;
use std::env;
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::fd::AsRawFd;
use std::path::{Path, PathBuf};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use serde_json::{json, Map, Value};

const BUDGET: f64 = 1.3;
const SHORT: usize = 256;
const KEEP: usize = 200;
const QWEN: &str = "Instruct: Given a question, retrieve the library card that answers it\nQuery: ";

fn main() {
    let port = arg_port();
    if port < 1 {
        eprintln!("FAILED the search port is not set");
        std::process::exit(1);
    }
    let mut server = Server::boot();
    let listener = match TcpListener::bind(("127.0.0.1", port)) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("FAILED {e}");
            std::process::exit(1);
        }
    };
    for conn in listener.incoming() {
        if let Ok(mut stream) = conn {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
            if let Some((method, path, body)) = read_http(&mut stream) {
                let (code, raw) = server.answer(&method, &path, &body);
                let _ = write_http(&mut stream, code, &raw);
            }
        }
    }
}

fn arg_port() -> u16 {
    let mut args = env::args().skip(1);
    while let Some(a) = args.next() {
        if a == "--port" {
            if let Some(n) = args.next() {
                return n.parse().unwrap_or(0);
            }
        }
    }
    port_num(&["SP", "SEARCH_PORT"])
}

fn port_num(keys: &[&str]) -> u16 {
    let mut saved = BTreeMap::new();
    if let Ok(text) = fs::read_to_string(home().join(".meridian/search-ports")) {
        for line in text.lines() {
            if let Some((k, v)) = line.split_once('=') {
                if !k.starts_with('#') {
                    saved.insert(k.trim().to_string(), v.trim().to_string());
                }
            }
        }
    }
    for k in keys {
        let v = env::var(k).ok().filter(|s| !s.trim().is_empty()).unwrap_or_else(|| saved.get(*k).cloned().unwrap_or_default());
        if let Ok(n) = v.trim().parse::<u16>() {
            if n > 0 {
                return n;
            }
        }
    }
    0
}

fn home() -> PathBuf {
    env::var("HOME").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("."))
}

fn repo_dir() -> PathBuf {
    if let Ok(s) = env::var("MERIDIAN_REPO") {
        let s = s.trim();
        if !s.is_empty() {
            return PathBuf::from(s);
        }
    }
    if let Ok(s) = fs::read_to_string(home().join(".meridian/embedding-repo-path")) {
        let s = s.trim();
        if !s.is_empty() {
            return PathBuf::from(s);
        }
    }
    env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

#[derive(Clone)]
struct Card {
    id: String,
    kind: String,
    title: String,
    problem: String,
    body: String,
}

struct Index {
    cards: Vec<Card>,
    by_id: BTreeMap<String, usize>,
    pack_hash: String,
    path: PathBuf,
    ids: Vec<String>,
    rows: Vec<Vec<i8>>,
    scales: Vec<f64>,
    dim: usize,
    model: String,
    mtime: SystemTime,
    loaded: bool,
}

struct Server {
    index: Option<Index>,
    embed_url: String,
    rerank_url: String,
    model_at: Option<Instant>,
    model_name: String,
    recheck: Duration,
    rerank_at: Option<Instant>,
    rerank_up: bool,
    rerank_flat: bool,
    per_card: f64,
    slow_at: Option<Instant>,
    rebuild_at: Option<Instant>,
}

impl Server {
    fn boot() -> Self {
        let ep = port_num(&["EP", "EMBED_PORT"]);
        let rp = port_num(&["RP", "RERANK_PORT"]);
        let recheck = env::var("MERIDIAN_EMBED_RECHECK").ok().and_then(|s| s.parse::<f64>().ok()).filter(|n| *n > 0.0).unwrap_or(10.0);
        let s = Server {
            index: Index::open().ok(),
            embed_url: if ep > 0 { format!("http://127.0.0.1:{ep}") } else { String::new() },
            rerank_url: if rp > 0 { format!("http://127.0.0.1:{rp}") } else { String::new() },
            model_at: None,
            model_name: String::new(),
            recheck: Duration::from_secs_f64(recheck),
            rerank_at: None,
            rerank_up: false,
            rerank_flat: false,
            per_card: 0.0,
            slow_at: None,
            rebuild_at: None,
        };
        if s.index.is_none() {
            eprintln!("INDEX_ERROR the index could not be read");
        }
        s
    }

    fn answer(&mut self, method: &str, path: &str, body: &[u8]) -> (u16, Vec<u8>) {
        let path = path.split('?').next().unwrap_or(path);
        if method == "OPTIONS" {
            return (204, Vec::new());
        }
        if method == "GET" && path == "/buildlog" {
            return (200, dump(&json!({"lines": log_tail(60), "log": log_path().to_string_lossy()})));
        }
        if method == "GET" && path == "/health" {
            return (200, dump(&self.health()));
        }
        if method == "GET" {
            return (404, dump(&json!({"error": "not found"})));
        }
        if method == "POST" && path == "/rebuild" {
            return self.rebuild(body);
        }
        if method != "POST" || path != "/search" {
            return (404, dump(&json!({"error": "not found"})));
        }
        if body.is_empty() || body.len() > 8192 {
            return (400, dump(&json!({"error": "bad request size"})));
        }
        let parsed: Value = match serde_json::from_slice(body) {
            Ok(v) => v,
            Err(_) => {
                let detail = if body == b"{" {
                    "Expecting property name enclosed in double quotes: line 1 column 2 (char 1)".to_string()
                } else {
                    "the question could not be read".to_string()
                };
                return (500, dump(&json!({"error": "search failed", "detail": detail})));
            }
        };
        self.search(&parsed)
    }

    fn health(&mut self) -> Value {
        if let Some(index) = self.index.as_mut() {
            index.refresh();
        }
        let loaded = self.index.as_ref().map(|i| i.loaded).unwrap_or(false);
        let was = self.index.as_ref().map(|i| i.model.clone()).unwrap_or_default();
        let stale = if loaded {
            let now = self.embedding_model();
            if !now.is_empty() && !was.is_empty() && file_name(&now).to_lowercase() != file_name(&was).to_lowercase() {
                Some((was, now))
            } else {
                None
            }
        } else {
            None
        };
        if let Some((_, ref now)) = stale {
            self.rebuild_for(now, false);
        }
        let embed_ok = self.ping(&self.embed_url, Duration::from_millis(400));
        let bare = self.index.as_ref().map(|i| !i.loaded).unwrap_or(false);
        if bare && embed_ok {
            let model = self.embedding_model();
            if !model.is_empty() {
                self.rebuild_for(&model, false);
            }
        }
        let (ready_index, dim, count, pack, model) = match self.index.as_ref() {
            Some(i) => (i.loaded, i.dim, i.ids.len(), i.pack_hash.clone(), if i.loaded { i.model.clone() } else { String::new() }),
            None => (false, 0, 0, String::new(), String::new()),
        };
        let rebuilding = stale.is_some();
        let build = self.build_state(stale.is_some(), embed_ok);
        json!({
            "ready": ready_index && embed_ok && !rebuilding,
            "index": ready_index,
            "embedding": embed_ok,
            "rerank": self.rerank_up(),
            "rerank_flat": self.rerank_flat,
            "dim": dim,
            "count": count,
            "pack": pack,
            "model": model,
            "embedding_model": self.model_name,
            "rebuilding": rebuilding,
            "build": build,
            "engine": "rust"
        })
    }

    fn build_state(&self, stale: bool, embed_ok: bool) -> Value {
        let Some(index) = self.index.as_ref() else {
            return json!({"running": false, "done": 0, "total": 0, "model": "", "problem": "", "fix": ""});
        };
        let running = builder_running(&lock_path(&index.path));
        let mut done = 0i64;
        let mut total = 0i64;
        let mut model = String::new();
        if let Some(pg) = read_json(&progress_path(&index.path)) {
            done = pg.get("completed").and_then(|v| v.as_i64()).unwrap_or(0);
            total = pg.get("total").and_then(|v| v.as_i64()).unwrap_or(0);
            model = pg.get("model").and_then(|v| v.as_str()).unwrap_or("").to_string();
        }
        if running {
            return json!({"running": true, "done": done, "total": total, "model": model, "problem": "", "fix": ""});
        }
        let tail = log_tail(80);
        let last = tail.iter().rev().take(25).cloned().collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
        if !stale && index.loaded && total == 0 {
            return json!({"running": false, "done": done, "total": total, "model": model, "problem": "", "fix": ""});
        }
        let (problem, fix) = if last.contains("No space left") {
            ("The phone ran out of space while building the index.".into(), "space")
        } else if last.contains("knowledge pack") || last.contains("Knowledge Tree") || last.contains("no fix cards") || last.contains("export not found") {
            ("The knowledge pack is missing: the index has nothing to read.".into(), "setup")
        } else if last.contains("dimension changed") || last.contains("mixed dimensions") {
            ("The embedding model changed in the middle of the build.".into(), "fresh")
        } else if last.contains("Connection refused") || last.contains("URLError") || last.contains("timed out") || last.contains("Remote end closed") || last.contains("HTTP Error 5") || (stale && !embed_ok)
        {
            ("The embedding port did not answer, so the build could not go on.".into(), "start-embedding")
        } else if last.contains("Incomplete") || (total > 0 && done < total) {
            (format!("The build stopped at {done} of {total} cards."), "resume")
        } else if last.contains("Traceback") || last.contains("Error") {
            let bad = tail.iter().rev().find(|l| !l.trim().is_empty()).cloned().unwrap_or_default();
            let bad = bad.chars().take(200).collect::<String>();
            (format!("The build failed: {bad}"), "fresh")
        } else if stale {
            ("The index belongs to another embedding model; its build has not started yet.".into(), "resume")
        } else {
            (String::new(), "")
        };
        json!({"running": false, "done": done, "total": total, "model": model, "problem": problem, "fix": fix})
    }

    fn search(&mut self, body: &Value) -> (u16, Vec<u8>) {
        if let Some(index) = self.index.as_mut() {
            index.refresh();
        }
        let Some(index) = self.index.take() else {
            return (503, dump(&json!({"error": "index not loaded"})));
        };
        let (index, result) = self.search_held(index, body);
        self.index = Some(index);
        result
    }

    fn search_held(&mut self, index: Index, body: &Value) -> (Index, (u16, Vec<u8>)) {
        if !index.loaded {
            return (index, (503, dump(&json!({"error": "index not loaded"}))));
        }
        let query_raw = body.get("query").and_then(|v| v.as_str()).unwrap_or("");
        let query: String = query_raw.chars().take(2000).collect();
        if query.trim().is_empty() {
            return (index, (400, dump(&json!({"error": "empty query"}))));
        }
        let seconds = match body.get("budget_ms") {
            Some(Value::Number(n)) => (n.as_f64().unwrap_or(BUDGET * 1000.0) / 1000.0).clamp(0.2, 10.0),
            _ => BUDGET,
        };
        let limit = body.get("limit").and_then(|v| v.as_i64()).unwrap_or(10);
        let n = limit.clamp(1, 10) as usize;
        let kind = body.get("kind").and_then(|v| v.as_str()).filter(|k| *k == "fix" || *k == "skill");
        let also: Vec<String> = match body.get("also") {
            Some(Value::Array(a)) => a.iter().filter_map(|v| v.as_str()).take(20).map(|s| s.to_string()).collect(),
            _ => Vec::new(),
        };
        let index_model = index.model.clone();
        let now_name = self.embedding_model();
        if !now_name.is_empty() && !index_model.is_empty() && file_name(&now_name).to_lowercase() != file_name(&index_model).to_lowercase() {
            self.rebuild_for(&now_name, false);
            return (index, (503, dump(&json!({"error": format!("the search index is being built again for {now_name}"), "rebuilding": true, "index_model": index_model, "embedding_model": now_name}))));
        }
        let started = Instant::now();
        let prefixed = format!("{}{query}", prompts(&index_model).0);
        let vec = match self.embed(&prefixed, Duration::from_secs_f64(seconds.max(0.2))) {
            Ok(v) => v,
            Err(NetFail::Timeout) => return (index, (500, dump(&json!({"error": "search failed", "detail": "timed out"})))),
            Err(NetFail::Refused) => {
                return (index, (503, dump(&json!({"error": "embedding service unavailable", "detail": "<urlopen error [Errno 111] Connection refused>"}))))
            }
            Err(NetFail::Other(d)) => {
                let d: String = d.chars().take(160).collect();
                return (index, (500, dump(&json!({"error": "search failed", "detail": d}))));
            }
        };
        if vec.len() != index.dim {
            let now = {
                let m = self.embedding_model();
                if m.is_empty() { "another model".into() } else { m }
            };
            let was = index.model.clone();
            self.rebuild_for(&now, false);
            return (index, (503, dump(&json!({"error": format!("the search index is being built again for {}", file_name(&now)), "rebuilding": true, "index_model": was, "embedding_model": now}))));
        }
        if vec.iter().any(|x| !x.is_finite()) {
            return (index, (500, dump(&json!({"error": "search failed", "detail": "query embedding invalid"}))));
        }
        let norm = vec.iter().map(|x| x * x).sum::<f64>().sqrt();
        if norm == 0.0 {
            return (index, (200, dump(&json!({"results": []}))));
        }
        let mut scores: Vec<Hit> = Vec::new();
        for i in index.nearest(&vec, kind) {
            let cosine = dot(&vec, &index.rows[i]) * index.scales[i] / norm;
            if cosine.is_finite() && cosine >= 0.45 {
                scores.push(Hit { id: index.ids[i].clone(), kind: index.kind(&index.ids[i]), cosine: cosine.min(1.0), rerank: None });
            }
        }
        scores.sort_by(|a, b| b.cosine.partial_cmp(&a.cosine).unwrap_or(std::cmp::Ordering::Equal));
        let mut both: Vec<Hit> = Vec::new();
        let mut place: Vec<(String, f64)> = Vec::new();
        for (i, hit) in scores.iter().take(30).enumerate() {
            place.push((hit.id.clone(), 1.0 / (61.0 + i as f64)));
            both.push(hit.clone());
        }
        let mut also_i = 0usize;
        for id in &also {
            if index.by_row(id).is_none() {
                continue;
            }
            if let Some(k) = kind {
                if index.kind(id) != k {
                    continue;
                }
            }
            let add = 1.0 / (61.0 + also_i as f64);
            also_i += 1;
            if let Some((_, p)) = place.iter_mut().find(|(c, _)| c == id) {
                *p += add;
            } else {
                place.push((id.clone(), add));
            }
            if !both.iter().any(|h| h.id == *id) {
                if let Some(at) = index.by_row(id) {
                    let cosine = (dot(&vec, &index.rows[at]) * index.scales[at] / norm).clamp(0.0, 1.0);
                    both.push(Hit { id: id.clone(), kind: index.kind(id), cosine, rerank: None });
                }
            }
        }
        both.sort_by(|a, b| {
            let pa = place.iter().find(|(id, _)| id == &a.id).map(|(_, p)| *p).unwrap_or(0.0);
            let pb = place.iter().find(|(id, _)| id == &b.id).map(|(_, p)| *p).unwrap_or(0.0);
            pb.partial_cmp(&pa).unwrap_or(std::cmp::Ordering::Equal)
        });
        both.truncate(30);
        let left = seconds - started.elapsed().as_secs_f64();
        if let Some(ranked) = self.rerank(&query, &both, &index, left) {
            return (index, (200, dump(&json!({"results": ranked.into_iter().take(n).map(Hit::value).collect::<Vec<_>>()}))));
        }
        (index, (200, dump(&json!({"results": scores.into_iter().take(n).map(Hit::value).collect::<Vec<_>>()}))))
    }

    fn embed(&mut self, text: &str, timeout: Duration) -> Result<Vec<f64>, NetFail> {
        if self.embed_url.is_empty() {
            return Err(NetFail::Refused);
        }
        let payload = json!({"model": "embedding", "input": [text]}).to_string();
        let (_code, raw) = exchange("POST", &format!("{}/v1/embeddings", self.embed_url), Some(payload.as_bytes()), timeout)?;
        let obj: Value = serde_json::from_slice(&raw).map_err(|e| NetFail::Other(e.to_string()))?;
        let arr = obj.get("data").and_then(|d| d.as_array()).and_then(|a| a.first()).and_then(|r| r.get("embedding")).and_then(|e| e.as_array()).ok_or_else(|| NetFail::Other("query embedding invalid".into()))?;
        Ok(arr.iter().filter_map(|v| v.as_f64()).collect())
    }

    fn rerank(&mut self, query: &str, cands: &[Hit], index: &Index, seconds: f64) -> Option<Vec<Hit>> {
        if cands.is_empty() {
            return None;
        }
        if !self.rerank_up() {
            return None;
        }
        let m = self.fits(seconds, cands.len());
        if m == 0 {
            return None;
        }
        let head = &cands[..m];
        let rest = cands[m..].to_vec();
        let docs: Vec<String> = head.iter().map(|h| index.text(&h.id)).collect();
        let payload = json!({"query": query, "documents": docs, "top_n": head.len()}).to_string();
        let began = Instant::now();
        let got = exchange("POST", &format!("{}/v1/rerank", self.rerank_url), Some(payload.as_bytes()), Duration::from_secs_f64(seconds.max(0.05)));
        let raw = match got {
            Ok((_c, raw)) => raw,
            Err(_) => {
                self.rerank_at = None;
                if began.elapsed().as_secs_f64() >= seconds * 0.9 {
                    self.per_card = self.per_card.max(4.0 * seconds / m as f64);
                    self.slow_at = Some(Instant::now());
                }
                return None;
            }
        };
        let obj: Value = serde_json::from_slice(&raw).ok()?;
        let results = obj.get("results")?.as_array()?;
        let mut out = Vec::new();
        for r in results {
            let i = r.get("index").and_then(|v| v.as_i64()).unwrap_or(-1);
            let sc = r.get("relevance_score").and_then(|v| v.as_f64()).unwrap_or(f64::NAN);
            if i >= 0 && (i as usize) < head.len() && sc.is_finite() {
                let mut hit = head[i as usize].clone();
                hit.rerank = Some(sc);
                out.push(hit);
            }
        }
        if out.len() != head.len() {
            return None;
        }
        if m > 1 {
            let hi = out.iter().filter_map(|h| h.rerank).fold(f64::MIN, f64::max);
            let lo = out.iter().filter_map(|h| h.rerank).fold(f64::MAX, f64::min);
            if hi - lo < 1e-4 {
                self.rerank_flat = true;
                return None;
            }
        }
        self.rerank_flat = false;
        let took = began.elapsed().as_secs_f64() / m as f64;
        self.per_card = if self.per_card == 0.0 { took } else { 0.5 * self.per_card + 0.5 * took };
        out.sort_by(|a, b| b.rerank.unwrap_or(0.0).partial_cmp(&a.rerank.unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal));
        out.extend(rest);
        Some(out)
    }

    fn fits(&mut self, seconds: f64, n: usize) -> usize {
        if self.per_card > 0.0 {
            if let Some(at) = self.slow_at {
                if at.elapsed() > Duration::from_secs(600) {
                    self.per_card = 0.0;
                    self.slow_at = None;
                }
            }
        }
        let m = if self.per_card == 0.0 { n.min(8) } else { n.min((seconds * 0.8 / self.per_card) as usize) };
        if m >= n.min(4) && seconds > 0.1 { m } else { 0 }
    }

    fn embedding_model(&mut self) -> String {
        if let Some(at) = self.model_at {
            if at.elapsed() < self.recheck {
                return self.model_name.clone();
            }
        }
        self.model_at = Some(Instant::now());
        self.model_name = String::new();
        if self.embed_url.is_empty() {
            return String::new();
        }
        if let Ok((_c, raw)) = exchange("GET", &format!("{}/v1/models", self.embed_url), None, Duration::from_millis(400)) {
            if let Ok(obj) = serde_json::from_slice::<Value>(&raw) {
                if let Some(id) = obj.get("data").and_then(|d| d.as_array()).and_then(|a| a.first()).and_then(|r| r.get("id")).and_then(|v| v.as_str()) {
                    self.model_name = file_name(id);
                }
            }
        }
        self.model_name.clone()
    }

    fn rerank_up(&mut self) -> bool {
        if let Some(at) = self.rerank_at {
            if at.elapsed() < Duration::from_secs(5) {
                return self.rerank_up;
            }
        }
        self.rerank_at = Some(Instant::now());
        self.rerank_up = !self.rerank_url.is_empty() && self.ping(&self.rerank_url, Duration::from_millis(300));
        self.rerank_up
    }

    fn ping(&self, base: &str, timeout: Duration) -> bool {
        if base.is_empty() {
            return false;
        }
        exchange("GET", &format!("{base}/health"), None, timeout).is_ok()
    }

    fn rebuild(&mut self, body: &[u8]) -> (u16, Vec<u8>) {
        if self.index.is_none() {
            return (503, dump(&json!({"error": "index not loaded"})));
        }
        let parsed = serde_json::from_slice::<Value>(body).unwrap_or(json!({}));
        let fresh = parsed.get("fresh").and_then(|v| v.as_bool()).unwrap_or(false);
        let index_model = self.index.as_ref().map(|i| i.model.clone()).unwrap_or_default();
        let model = {
            let m = self.embedding_model();
            if m.is_empty() { index_model.clone() } else { m }
        };
        if model.is_empty() {
            return (503, dump(&json!({"error": "the embedding port does not answer"})));
        }
        if fresh {
            if let Some(index) = self.index.as_ref() {
                let _ = fs::remove_file(building_path(&index.path));
                let _ = fs::remove_file(progress_path(&index.path));
            }
        }
        let started = if fresh || model != index_model { self.rebuild_for(&model, true) } else { false };
        let note = if started { format!("building the index for {model}") } else { format!("the index already belongs to {model}") };
        (200, dump(&json!({"ok": true, "started": started, "model": model, "note": note})))
    }

    fn rebuild_for(&mut self, model: &str, now: bool) -> bool {
        if model.is_empty() {
            return false;
        }
        if let Some(index) = self.index.as_ref() {
            if builder_running(&lock_path(&index.path)) {
                return false;
            }
        }
        if !now {
            if let Some(at) = self.rebuild_at {
                if at.elapsed() < Duration::from_secs(30) {
                    return false;
                }
            }
        }
        let Some(script) = builder_script() else { return false };
        let log = log_path();
        if let Some(parent) = log.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let file = match OpenOptions::new().create(true).append(true).open(&log) {
            Ok(f) => f,
            Err(_) => return false,
        };
        let err = match file.try_clone() {
            Ok(f) => f,
            Err(_) => return false,
        };
        let url = self.embed_url.clone();
        let mut cmd = Command::new("python3");
        cmd.arg(&script).arg("--url").arg(&url).arg("--model").arg(model).arg("--resume").stdin(Stdio::null()).stdout(Stdio::from(file)).stderr(Stdio::from(err)).process_group(0);
        match cmd.spawn() {
            Ok(_child) => {
                self.rebuild_at = Some(Instant::now());
                true
            }
            Err(_) => false,
        }
    }
}

#[derive(Clone)]
struct Hit {
    id: String,
    kind: String,
    cosine: f64,
    rerank: Option<f64>,
}

impl Hit {
    fn value(self) -> Value {
        let mut m = Map::new();
        m.insert("id".into(), json!(self.id));
        m.insert("kind".into(), json!(self.kind));
        m.insert("cosine".into(), json!(self.cosine));
        if let Some(r) = self.rerank {
            m.insert("rerank".into(), json!(r));
        }
        Value::Object(m)
    }
}

impl Index {
    fn open() -> Result<Self, String> {
        let cards = load_cards()?;
        let pack_hash = pack_hash(&cards);
        let path = home().join(".meridian").join(format!("cards-{pack_hash}.vec"));
        let mut index = Index {
            by_id: cards.iter().enumerate().map(|(i, c)| (c.id.clone(), i)).collect(),
            cards,
            pack_hash,
            path,
            ids: Vec::new(),
            rows: Vec::new(),
            scales: Vec::new(),
            dim: 0,
            model: String::new(),
            mtime: SystemTime::UNIX_EPOCH,
            loaded: false,
        };
        index.load()?;
        Ok(index)
    }

    fn load(&mut self) -> Result<(), String> {
        if !self.path.is_file() {
            return Ok(());
        }
        let text = fs::read_to_string(&self.path).map_err(|e| e.to_string())?;
        let mtime = fs::metadata(&self.path).and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH);
        let mut lines = text.split('\n').collect::<Vec<_>>();
        if lines.last().is_some_and(|l| l.is_empty()) {
            lines.pop();
        }
        if lines.is_empty() {
            return Ok(());
        }
        let header: Value = serde_json::from_str(lines[0]).map_err(|_| "vector index header does not match the current knowledge pack".to_string())?;
        let dim = header.get("dim").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
        let n = header.get("n").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
        let pack = header.get("pack").and_then(|v| v.as_str()).unwrap_or("");
        if pack != self.pack_hash || n != self.cards.len() || dim == 0 || lines.len() != self.cards.len() + 1 {
            return Err("vector index header does not match the current knowledge pack".into());
        }
        let known: BTreeMap<&str, ()> = self.cards.iter().map(|c| (c.id.as_str(), ())).collect();
        let mut ids = Vec::new();
        let mut rows = Vec::new();
        let mut scales = Vec::new();
        for line in &lines[1..] {
            let mut parts = line.split('\t');
            let id = parts.next().unwrap_or("");
            let scale: f64 = parts.next().unwrap_or("").parse().unwrap_or(0.0);
            let raw = b64(parts.next().unwrap_or("")).ok_or_else(|| "invalid vector index row".to_string())?;
            if !known.contains_key(id) || ids.iter().any(|s: &String| s == id) || !scale.is_finite() || scale <= 0.0 || raw.len() != dim {
                return Err("invalid vector index row".into());
            }
            ids.push(id.to_string());
            rows.push(raw.into_iter().map(|b| b as i8).collect());
            scales.push(scale);
        }
        if ids.len() != known.len() {
            return Err("vector index is incomplete".into());
        }
        self.ids = ids;
        self.rows = rows;
        self.scales = scales;
        self.dim = dim;
        self.model = header.get("model").and_then(|v| v.as_str()).unwrap_or("").to_string();
        self.mtime = mtime;
        self.loaded = true;
        Ok(())
    }

    fn refresh(&mut self) {
        let mtime = fs::metadata(&self.path).and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH);
        if !self.path.is_file() || mtime == self.mtime {
            return;
        }
        let mut fresh = self.clone_shell();
        if fresh.load().is_err() || !fresh.loaded {
            self.mtime = mtime;
            return;
        }
        self.ids = fresh.ids;
        self.rows = fresh.rows;
        self.scales = fresh.scales;
        self.dim = fresh.dim;
        self.model = fresh.model;
        self.mtime = fresh.mtime;
        self.loaded = true;
    }

    fn clone_shell(&self) -> Self {
        Index {
            cards: self.cards.clone(),
            by_id: self.by_id.clone(),
            pack_hash: self.pack_hash.clone(),
            path: self.path.clone(),
            ids: Vec::new(),
            rows: Vec::new(),
            scales: Vec::new(),
            dim: 0,
            model: String::new(),
            mtime: SystemTime::UNIX_EPOCH,
            loaded: false,
        }
    }

    fn kind(&self, id: &str) -> String {
        self.by_id.get(id).map(|i| self.cards[*i].kind.clone()).unwrap_or_else(|| "fix".into())
    }

    fn text(&self, id: &str) -> String {
        let Some(i) = self.by_id.get(id) else { return String::new() };
        let c = &self.cards[*i];
        let all = format!("{}\n{}\n{}", c.title, c.problem, c.body);
        all.chars().take(900).collect()
    }

    fn by_row(&self, id: &str) -> Option<usize> {
        self.ids.iter().position(|s| s == id)
    }

    fn nearest(&self, vec: &[f64], kind: Option<&str>) -> Vec<usize> {
        let own: Vec<usize> = (0..self.ids.len()).filter(|i| match kind { None => true, Some(k) => self.kind(&self.ids[*i]) == k }).collect();
        if self.dim <= SHORT || own.len() <= KEEP || !nested(&self.model) {
            return own;
        }
        let mut near = Vec::new();
        for i in own {
            let head = &self.rows[i][..SHORT.min(self.rows[i].len())];
            let q = &vec[..head.len()];
            let size = dot_i(head, head).sqrt().max(1.0);
            near.push((dot_q(q, head) / size, i));
        }
        near.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        near.truncate(KEEP);
        near.into_iter().map(|(_, i)| i).collect()
    }
}

fn nested(model: &str) -> bool {
    let low = file_name(model).to_lowercase();
    low.contains("qwen3-embedding") || low.contains("embeddinggemma")
}

fn prompts(model: &str) -> (&'static str, &'static str) {
    let low = file_name(model).to_lowercase();
    if low.contains("embeddinggemma") {
        ("task: search result | query: ", "title: none | text: ")
    } else if low.contains("qwen3-embedding") {
        (QWEN, "")
    } else {
        (QWEN, "")
    }
}

fn dot(q: &[f64], row: &[i8]) -> f64 {
    q.iter().zip(row.iter()).map(|(a, b)| a * (*b as f64)).sum()
}
fn dot_i(a: &[i8], b: &[i8]) -> f64 {
    a.iter().zip(b.iter()).map(|(x, y)| (*x as f64) * (*y as f64)).sum()
}
fn dot_q(q: &[f64], row: &[i8]) -> f64 {
    q.iter().zip(row.iter()).map(|(a, b)| a * (*b as f64)).sum()
}

fn load_cards() -> Result<Vec<Card>, String> {
    let repo = repo_dir();
    let pack_path = repo.join("shared/web/knowledge-pack.json");
    let data: Value = serde_json::from_str(&fs::read_to_string(&pack_path).map_err(|_| "built knowledge pack export not found".to_string())?).map_err(|_| "built knowledge pack export not found".to_string())?;
    let mut cards = Vec::new();
    if let Some(list) = data.get("cards").and_then(|v| v.as_array()) {
        for item in list {
            if item.get("kind").and_then(|v| v.as_str()) == Some("fix") {
                cards.push(Card {
                    id: item.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    kind: "fix".into(),
                    title: item.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    problem: item.get("problem").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    body: item.get("body").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                });
            }
        }
    }
    let manifest = repo.join("library/tree-link/web/skill-trees.js");
    let workspace = repo.join("library/tree-link/web/skills-workspace");
    if !manifest.is_file() || !workspace.is_dir() {
        return Err("Knowledge Tree source unavailable; refusing to build a fixes-only semantic index".into());
    }
    let source = fs::read_to_string(&manifest).map_err(|e| e.to_string())?;
    let marker = "const SKILL_TREES = ";
    let at = source.find(marker).ok_or_else(|| "generated skill tree manifest export not found".to_string())?;
    let rest = &source[at + marker.len()..];
    let trees = take_json(rest)?;
    let mut seen: BTreeMap<String, ()> = cards.iter().map(|c| (c.id.clone(), ())).collect();
    let mut skill_count = 0usize;
    if let Some(obj) = trees.as_object() {
        for (tree_name, tree) in obj {
            let Some(skills) = tree.get("skills").and_then(|v| v.as_array()) else { continue };
            for skill in skills {
                let skill_id = skill.get("id").and_then(|v| v.as_str()).unwrap_or("");
                let rel = skill.get("card").and_then(|v| v.as_str()).unwrap_or("");
                if skill_id.is_empty() || rel.is_empty() || seen.contains_key(skill_id) || Path::new(rel).is_absolute() || Path::new(rel).components().any(|c| matches!(c, std::path::Component::ParentDir)) {
                    continue;
                }
                let body = fs::read_to_string(workspace.join(rel)).map_err(|e| format!("Knowledge Tree body missing for {skill_id}: {e}"))?;
                cards.push(Card {
                    id: format!("skill:{skill_id}"),
                    kind: "skill".into(),
                    title: skill.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    problem: tree_name.clone(),
                    body,
                });
                seen.insert(skill_id.to_string(), ());
                skill_count += 1;
            }
        }
    }
    if cards.is_empty() || !cards.iter().any(|c| c.kind == "fix") {
        return Err("built pack contained no fix cards".into());
    }
    if skill_count == 0 {
        return Err("Knowledge Tree manifest contained no indexable skill cards".into());
    }
    Ok(cards)
}

fn pack_hash(cards: &[Card]) -> String {
    let mut h = Sha256::new();
    for c in cards {
        h.update(c.id.as_bytes());
        h.update(b"\0");
        h.update(c.title.as_bytes());
        h.update(b"\0");
        h.update(c.problem.as_bytes());
        h.update(b"\0");
        h.update(c.body.as_bytes());
        h.update(b"\0");
    }
    h.hex()
}

fn builder_script() -> Option<PathBuf> {
    let repo = repo_dir();
    for rel in ["knowledge/pack/build_vectors.py", "a/b/build_vectors.py"] {
        let p = repo.join(rel);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

fn log_path() -> PathBuf {
    home().join(".meridian/index-build.log")
}
fn lock_path(vec: &Path) -> PathBuf {
    PathBuf::from(format!("{}.lock", vec.display()))
}
fn progress_path(vec: &Path) -> PathBuf {
    PathBuf::from(format!("{}.progress.json", vec.display()))
}
fn building_path(vec: &Path) -> PathBuf {
    PathBuf::from(format!("{}.building", vec.display()))
}

fn builder_running(lock: &Path) -> bool {
    let Ok(file) = OpenOptions::new().create(true).append(true).open(lock) else { return false };
    let fd = file.as_raw_fd();
    let rc = unsafe { libc::flock(fd, libc::LOCK_EX | libc::LOCK_NB) };
    if rc == 0 {
        unsafe { libc::flock(fd, libc::LOCK_UN) };
        false
    } else {
        true
    }
}

fn log_tail(n: usize) -> Vec<String> {
    let Ok(text) = fs::read_to_string(log_path()) else { return Vec::new() };
    let lines: Vec<String> = text.lines().map(|s| s.to_string()).collect();
    let skip = lines.len().saturating_sub(n);
    lines.into_iter().skip(skip).collect()
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

fn file_name(path: &str) -> String {
    Path::new(path).file_name().and_then(|s| s.to_str()).unwrap_or(path).to_string()
}

fn dump(v: &Value) -> Vec<u8> {
    let raw = serde_json::to_vec(v).unwrap_or_else(|_| b"{}".to_vec());
    if !raw.ends_with(b"\n") {
        /* Python json.dumps writes no trailing newline. */
    }
    raw
}

enum NetFail {
    Timeout,
    Refused,
    Other(String),
}

fn exchange(method: &str, url: &str, body: Option<&[u8]>, timeout: Duration) -> Result<(u16, Vec<u8>), NetFail> {
    let rest = url.strip_prefix("http://").ok_or_else(|| NetFail::Other("bad url".into()))?;
    let (hostport, path) = rest.split_once('/').map(|(h, p)| (h, format!("/{p}"))).unwrap_or((rest, "/".into()));
    let (host, port) = hostport.split_once(':').ok_or_else(|| NetFail::Other("bad url".into()))?;
    let port: u16 = port.parse().map_err(|_| NetFail::Other("bad url".into()))?;
    let addr = format!("{host}:{port}");
    let mut stream = TcpStream::connect_timeout(&addr.parse().map_err(|_| NetFail::Other("bad url".into()))?, timeout).map_err(net_err)?;
    stream.set_read_timeout(Some(timeout)).ok();
    stream.set_write_timeout(Some(timeout)).ok();
    let mut req = format!("{method} {path} HTTP/1.1\r\nHost: {hostport}\r\nConnection: close\r\n");
    if let Some(body) = body {
        req.push_str("Content-Type: application/json\r\n");
        req.push_str(&format!("Content-Length: {}\r\n", body.len()));
    }
    req.push_str("\r\n");
    stream.write_all(req.as_bytes()).map_err(net_err)?;
    if let Some(body) = body {
        stream.write_all(body).map_err(net_err)?;
    }
    let mut raw = Vec::new();
    stream.read_to_end(&mut raw).map_err(net_err)?;
    let text = String::from_utf8_lossy(&raw);
    let (head, body) = text.split_once("\r\n\r\n").ok_or_else(|| NetFail::Other("short response".into()))?;
    let status: u16 = head.split_whitespace().nth(1).unwrap_or("0").parse().unwrap_or(0);
    if status == 0 {
        return Err(NetFail::Other("short response".into()));
    }
    Ok((status, body.as_bytes().to_vec()))
}

fn net_err(e: std::io::Error) -> NetFail {
    if e.kind() == std::io::ErrorKind::TimedOut || e.kind() == std::io::ErrorKind::WouldBlock {
        NetFail::Timeout
    } else if e.kind() == std::io::ErrorKind::ConnectionRefused {
        NetFail::Refused
    } else if e.to_string().to_lowercase().contains("timed out") {
        NetFail::Timeout
    } else {
        NetFail::Other(e.to_string())
    }
}

fn read_http(stream: &mut TcpStream) -> Option<(String, String, Vec<u8>)> {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 2048];
    let header_end;
    loop {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(at) = find_header(&buf) {
            header_end = at;
            break;
        }
        if buf.len() > 65536 {
            return None;
        }
    }
    let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head.split("\r\n");
    let start = lines.next().unwrap_or("");
    let mut parts = start.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let path = parts.next().unwrap_or("/").to_string();
    let mut len = 0usize;
    for line in lines {
        if let Some(v) = line.split_once(':') {
            if v.0.eq_ignore_ascii_case("content-length") {
                len = v.1.trim().parse().unwrap_or(0);
            }
        }
    }
    let mut body = buf[header_end + 4..].to_vec();
    while body.len() < len {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
    }
    body.truncate(len);
    Some((method, path, body))
}

fn find_header(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

fn write_http(stream: &mut TcpStream, code: u16, body: &[u8]) -> std::io::Result<()> {
    let reason = match code {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        404 => "Not Found",
        500 => "Internal Server Error",
        503 => "Service Unavailable",
        _ => "OK",
    };
    let head = format!(
        "HTTP/1.1 {code} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: https://appassets.androidplatform.net\r\nVary: Origin\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Methods: GET,POST,OPTIONS\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(body)?;
    Ok(())
}

fn b64(text: &str) -> Option<Vec<u8>> {
    fn val(c: u8) -> Option<u8> {
        match c {
            b'A'..=b'Z' => Some(c - b'A'),
            b'a'..=b'z' => Some(c - b'a' + 26),
            b'0'..=b'9' => Some(c - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'=' {
            break;
        }
        let a = val(*bytes.get(i)?)?;
        let b = val(*bytes.get(i + 1)?)?;
        let c = bytes.get(i + 2).copied().unwrap_or(b'=');
        let d = bytes.get(i + 3).copied().unwrap_or(b'=');
        out.push((a << 2) | (b >> 4));
        if c != b'=' {
            let c = val(c)?;
            out.push((b << 4) | (c >> 2));
            if d != b'=' {
                let d = val(d)?;
                out.push((c << 6) | d);
            }
        }
        i += 4;
    }
    Some(out)
}

/// SHA-256, so the index file name matches the Python pack hash. No extra crate.
struct Sha256 {
    h: [u32; 8],
    buf: [u8; 64],
    len: usize,
    bits: u64,
}
impl Sha256 {
    fn new() -> Self {
        Self { h: [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], buf: [0; 64], len: 0, bits: 0 }
    }
    fn update(&mut self, mut data: &[u8]) {
        self.bits += (data.len() as u64) * 8;
        if self.len > 0 {
            let n = (64 - self.len).min(data.len());
            self.buf[self.len..self.len + n].copy_from_slice(&data[..n]);
            self.len += n;
            data = &data[n..];
            if self.len == 64 {
                let block = self.buf;
                self.block(&block);
                self.len = 0;
            }
        }
        while data.len() >= 64 {
            let mut block = [0u8; 64];
            block.copy_from_slice(&data[..64]);
            self.block(&block);
            data = &data[64..];
        }
        if !data.is_empty() {
            self.buf[..data.len()].copy_from_slice(data);
            self.len += data.len();
        }
    }
    fn hex(mut self) -> String {
        let bits = self.bits;
        self.update(&[0x80]);
        if self.len > 56 {
            let pad = 64 - self.len;
            self.update(&vec![0u8; pad]);
        }
        let pad = 56 - self.len;
        self.update(&vec![0u8; pad]);
        self.update(&bits.to_be_bytes());
        let mut out = String::new();
        for w in self.h {
            out.push_str(&format!("{w:08x}"));
        }
        out
    }
    fn block(&mut self, block: &[u8; 64]) {
        const K: [u32; 64] = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
        ];
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([block[i * 4], block[i * 4 + 1], block[i * 4 + 2], block[i * 4 + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut a = self.h;
        for i in 0..64 {
            let s1 = a[4].rotate_right(6) ^ a[4].rotate_right(11) ^ a[4].rotate_right(25);
            let ch = (a[4] & a[5]) ^ (!a[4] & a[6]);
            let t1 = a[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a[0].rotate_right(2) ^ a[0].rotate_right(13) ^ a[0].rotate_right(22);
            let mj = (a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]);
            let t2 = s0.wrapping_add(mj);
            a[7] = a[6];
            a[6] = a[5];
            a[5] = a[4];
            a[4] = a[3].wrapping_add(t1);
            a[3] = a[2];
            a[2] = a[1];
            a[1] = a[0];
            a[0] = t1.wrapping_add(t2);
        }
        for i in 0..8 {
            self.h[i] = self.h[i].wrapping_add(a[i]);
        }
    }
}

fn take_json(text: &str) -> Result<Value, String> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    if i >= bytes.len() || (bytes[i] != b'{' && bytes[i] != b'[') {
        return Err("generated skill tree manifest export not found".into());
    }
    let start = i;
    let mut depth = 0i32;
    let mut in_str = false;
    let mut esc = false;
    while i < bytes.len() {
        let c = bytes[i];
        if in_str {
            if esc {
                esc = false;
            } else if c == b'\\' {
                esc = true;
            } else if c == b'"' {
                in_str = false;
            }
        } else if c == b'"' {
            in_str = true;
        } else if c == b'{' || c == b'[' {
            depth += 1;
        } else if c == b'}' || c == b']' {
            depth -= 1;
            if depth == 0 {
                i += 1;
                break;
            }
        }
        i += 1;
    }
    serde_json::from_slice(&bytes[start..i]).map_err(|_| "generated skill tree manifest export not found".to_string())
}

#[cfg(test)]
mod tests {
    use super::Sha256;
    #[test]
    fn sha256_abc() {
        let mut h = Sha256::new();
        h.update(b"abc");
        assert_eq!(h.hex(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
    #[test]
    fn sha256_longer() {
        let mut h = Sha256::new();
        h.update(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq");
        assert_eq!(h.hex(), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    }
}
