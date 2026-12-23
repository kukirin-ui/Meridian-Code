//! The six operations of meridian-scan: index, map, find, search, uses, impact.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use serde_json::{json, Value};

use crate::affinity::worker_count;
use crate::cache::{load_or_refresh, MAX_FILE_BYTES};
use crate::graph::UseGraph;
use crate::lang::Lang;
use crate::path::{canonical_root, inside, is_test_or_mock_path, is_test_path, rel_slash};
use crate::regex::Regex;

pub fn dispatch(op: &str, args: &Value) -> Result<Value, String> {
    if !args.is_object() {
        return Err("input must be a JSON object".to_string());
    }
    match op {
        "index" => op_index(args),
        "map" => op_map(args),
        "find" => op_find(args),
        "search" => op_search(args),
        "uses" => op_uses(args),
        "impact" => op_impact(args),
        "around" => crate::around::op_around(args),
        "edges" => op_edges(args),
        other => Err(format!(
            "unknown operation '{other}'; expected index, map, find, search, uses, impact, around, or edges"
        )),
    }
}

fn get_root(args: &Value) -> Result<PathBuf, String> {
    let raw = args
        .get("root")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'root'".to_string())?;
    canonical_root(raw)
}

fn string_or_array(val: Option<&Value>) -> Vec<String> {
    match val {
        Some(Value::String(s)) => {
            if s.trim().is_empty() {
                Vec::new()
            } else {
                vec![s.clone()]
            }
        }
        Some(Value::Array(arr)) => arr
            .iter()
            .filter_map(|v| v.as_str().map(|s| s.to_string()))
            .filter(|s| !s.trim().is_empty())
            .collect(),
        _ => Vec::new(),
    }
}

// ---------------- 1. index ----------------

fn op_index(args: &Value) -> Result<Value, String> {
    let t0 = Instant::now();
    let root = get_root(args)?;
    let (index, stats) = load_or_refresh(&root)?;

    let total_lines: u64 = index.files.iter().map(|f| f.lines as u64).sum();
    let total_defs: usize = index.files.iter().map(|f| f.defs.len()).sum();
    let code_files: usize = index.files.iter().filter(|f| f.lang.is_some()).count();

    let max_skipped = args
        .get("max")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize);
    let total_skipped = index.skipped.len();
    let truncated = max_skipped.is_some_and(|m| total_skipped > m);
    let limit = max_skipped.unwrap_or(total_skipped);

    let skipped: Vec<Value> = index
        .skipped
        .iter()
        .take(limit)
        .map(|s| json!({ "path": s.path, "why": s.why }))
        .collect();

    Ok(json!({
        "ok": true,
        "root": index.root,
        "files": index.files.len(),
        "code_files": code_files,
        "lines": total_lines,
        "definitions": total_defs,
        "skipped": skipped,
        "total": total_skipped,
        "truncated": truncated,
        "refreshed": stats.refreshed,
        "cached": stats.cached,
        "rebuilt": stats.rebuilt,
        "elapsed_ms": t0.elapsed().as_millis() as u64,
    }))
}

// ---------------- 2. map ----------------

fn op_map(args: &Value) -> Result<Value, String> {
    let root = get_root(args)?;
    let focus = string_or_array(args.get("focus"));
    let budget = args
        .get("budget")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .unwrap_or(8000)
        .max(200);

    let lang_filter: HashSet<String> = string_or_array(args.get("lang"))
        .into_iter()
        .map(|s| {
            Lang::from_name(&s)
                .map(|l| l.as_str().to_string())
                .unwrap_or_else(|| s.to_ascii_lowercase())
        })
        .collect();

    let (index, _) = load_or_refresh(&root)?;
    let graph = UseGraph::build(&index);
    let ranks = graph.pagerank(&index, &focus);

    // Collect candidate code files (or all files if none match code)
    let mut order: Vec<usize> = (0..index.files.len())
        .filter(|&i| {
            let f = &index.files[i];
            if !lang_filter.is_empty() {
                return f
                    .lang
                    .as_deref()
                    .is_some_and(|l| lang_filter.contains(l));
            }
            f.lang.is_some()
        })
        .collect();

    order.sort_by(|&a, &b| {
        ranks[b]
            .partial_cmp(&ranks[a])
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| index.files[b].defs.len().cmp(&index.files[a].defs.len()))
            .then_with(|| index.files[a].path.cmp(&index.files[b].path))
    });

    let mut map_text = String::new();
    let mut shown_files: Vec<Value> = Vec::new();

    for idx in order {
        let f = &index.files[idx];
        let header = format!("{} ({} lines)
", f.path, f.lines);
        if !map_text.is_empty() && map_text.len() + header.len() > budget {
            break;
        }

        // Rank definitions in this file by rarity-weighted score, then sureness, then line
        let mut def_idxs: Vec<usize> = (0..f.defs.len()).collect();
        def_idxs.sort_by(|&a, &b| {
            let da = &f.defs[a];
            let db = &f.defs[b];
            let sa = graph.def_rank_score(&da.name, da.sure);
            let sb = graph.def_rank_score(&db.name, db.sure);
            sb.partial_cmp(&sa)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| db.sure.cmp(&da.sure))
                .then_with(|| da.line.cmp(&db.line))
        });

        let mut block = header;
        let mut file_defs_json = Vec::new();

        for &di in def_idxs.iter().take(10) {
            let d = &f.defs[di];
            let uses_n = graph.symbol_file_uses.get(&d.name).copied().unwrap_or(0);
            let sure_tag = if d.sure { "" } else { " [unsure]" };
            let short_sig = clip_sig(&d.sig, 76);
            let line_str = if uses_n > 0 {
                format!(
                    "  {}: {} {} ({} refs){} — {short_sig}\n",
                    d.line, d.kind, d.name, uses_n, sure_tag
                )
            } else {
                format!("  {}: {} {}{} — {short_sig}\n", d.line, d.kind, d.name, sure_tag)
            };
            if map_text.len() + block.len() + line_str.len() > budget {
                break;
            }
            block.push_str(&line_str);
            file_defs_json.push(json!({
                "name": d.name,
                "kind": d.kind,
                "line": d.line,
                "sure": d.sure,
                "refs": uses_n,
                "sig": d.sig,
            }));
        }

        map_text.push_str(&block);
        shown_files.push(json!({
            "path": f.path,
            "lang": f.lang,
            "lines": f.lines,
            "rank": (ranks[idx] * 10000.0).round() / 10000.0,
            "defs": file_defs_json,
        }));
    }

    let chars = map_text.len();
    Ok(json!({
        "ok": true,
        "map": map_text,
        "files": shown_files,
        "total_files": index.files.len(),
        "shown_files": shown_files.len(),
        "budget": budget,
        "chars": chars,
    }))
}

// ---------------- 3. find ----------------

fn op_find(args: &Value) -> Result<Value, String> {
    let root = get_root(args)?;
    let raw_words = string_or_array(args.get("words"));
    if raw_words.is_empty() {
        return Err("missing required field 'words'".to_string());
    }
    let k = args
        .get("k")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .unwrap_or(20)
        .clamp(1, 200);

    let mut query_tokens: Vec<String> = Vec::new();
    let mut query_exact: HashSet<String> = HashSet::new();
    for w in &raw_words {
        for piece in w.split(|c: char| !c.is_alphanumeric() && c != '_' && c != '-') {
            let trimmed = piece.trim();
            if trimmed.len() >= 2 {
                query_exact.insert(trimmed.to_ascii_lowercase());
            }
            for tok in split_ident(trimmed) {
                if tok.len() >= 2 && !query_tokens.contains(&tok) {
                    query_tokens.push(tok);
                }
            }
        }
    }
    if query_tokens.is_empty() {
        return Err("words did not contain searchable terms".to_string());
    }

    let (index, _) = load_or_refresh(&root)?;
    let graph = UseGraph::build(&index);
    let ranks = graph.pagerank(&index, &[]);
    let max_rank = ranks.iter().copied().fold(0.0f64, f64::max).max(1e-9);

    struct Hit {
        path: String,
        name: Option<String>,
        kind: Option<String>,
        line: Option<u32>,
        sure: Option<bool>,
        score: f64,
        reason: String,
    }

    let mut hits: Vec<Hit> = Vec::new();
    // which names of the project hold each word: asked once, not again for every file that uses the name
    let holds: Vec<Vec<bool>> = {
        let low: Vec<String> = index.sym_table.iter().map(|s| s.to_ascii_lowercase()).collect();
        query_tokens.iter().map(|t| low.iter().map(|s| s.contains(t.as_str())).collect()).collect()
    };

    for (fi, f) in index.files.iter().enumerate() {
        let rank_boost = (ranks[fi] / max_rank) * 2.0;
        let path_tokens: HashSet<String> = split_path(&f.path).into_iter().collect();
        let path_matches: Vec<&String> = query_tokens
            .iter()
            .filter(|t| path_tokens.contains(t.as_str()))
            .collect();

        let test_factor = if is_test_or_mock_path(&f.path) { 0.45 } else { 1.0 };

        // Score file itself
        if !path_matches.is_empty() {
            let mut score = (path_matches.len() as f64) * 4.0 + rank_boost;
            let matched_uses = holds.iter().filter(|h| f.use_spans.iter().any(|sp| h.get(sp.sym_id as usize).copied().unwrap_or(false))).count();
            score += (matched_uses as f64) * 0.5;
            score *= test_factor;
            let joined: Vec<&str> = path_matches.iter().map(|s| s.as_str()).collect();
            hits.push(Hit {
                path: f.path.clone(),
                name: None,
                kind: Some("file".to_string()),
                line: None,
                sure: None,
                score,
                reason: format!("path matches: {}", joined.join(", ")),
            });
        }

        // Score definitions in this file
        for d in &f.defs {
            let d_lower = d.name.to_ascii_lowercase();
            let exact = query_exact.contains(&d_lower);
            if !exact && !query_tokens.iter().any(|t| d_lower.contains(t.as_str())) {
                continue; // a part of a name is always in the name
            }
            let def_tokens: HashSet<String> = split_ident(&d.name).into_iter().collect();
            let tok_matches: Vec<&String> = query_tokens
                .iter()
                .filter(|t| def_tokens.contains(t.as_str()))
                .collect();

            if !exact && tok_matches.is_empty() {
                continue;
            }

            let mut score = 0.0;
            let mut reasons = Vec::new();
            if exact {
                score += 12.0;
                reasons.push(format!("exact definition '{}'", d.name));
            }
            if !tok_matches.is_empty() {
                score += (tok_matches.len() as f64) * 5.0;
                let ratio = tok_matches.len() as f64 / def_tokens.len().max(1) as f64;
                score += ratio * 3.0;
                if !exact {
                    let joined: Vec<&str> = tok_matches.iter().map(|s| s.as_str()).collect();
                    reasons.push(format!("name tokens: {}", joined.join(", ")));
                }
            }
            if !path_matches.is_empty() {
                score += (path_matches.len() as f64) * 2.0;
                reasons.push("path match".to_string());
            }
            let refs = graph.symbol_file_uses.get(&d.name).copied().unwrap_or(0);
            if refs > 0 {
                score += (1.0 + refs as f64).ln() * 1.5;
            }
            score += rank_boost;
            if !d.sure {
                score *= 0.85;
            }
            score *= test_factor;

            hits.push(Hit {
                path: f.path.clone(),
                name: Some(d.name.clone()),
                kind: Some(d.kind.clone()),
                line: Some(d.line),
                sure: Some(d.sure),
                score,
                reason: reasons.join("; "),
            });
        }
    }

    hits.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.path.cmp(&b.path))
    });
    hits.truncate(k);

    let results: Vec<Value> = hits
        .into_iter()
        .map(|h| {
            let mut obj = json!({
                "path": h.path,
                "kind": h.kind,
                "score": (h.score * 100.0).round() / 100.0,
                "reason": h.reason,
            });
            if let Some(m) = obj.as_object_mut() {
                if let Some(n) = h.name {
                    m.insert("name".to_string(), json!(n));
                }
                if let Some(ln) = h.line {
                    m.insert("line".to_string(), json!(ln));
                }
                if let Some(s) = h.sure {
                    m.insert("sure".to_string(), json!(s));
                }
            }
            obj
        })
        .collect();

    Ok(json!({
        "ok": true,
        "tokens": query_tokens,
        "results": results,
    }))
}

// ---------------- 4. search ----------------

fn op_search(args: &Value) -> Result<Value, String> {
    let root = get_root(args)?;
    let pattern = args
        .get("pattern")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'pattern'".to_string())?;
    if pattern.is_empty() {
        return Err("pattern cannot be empty".to_string());
    }
    let use_regex = args.get("regex").and_then(|v| v.as_bool()).unwrap_or(false);
    let max_hits = args
        .get("max")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .unwrap_or(100)
        .clamp(1, 2000);

    let compiled_re = if use_regex {
        Some(Regex::compile(pattern)?)
    } else {
        None
    };

    let scope_rel = match args.get("path").and_then(|v| v.as_str()) {
        Some(p) if !p.trim().is_empty() && p.trim() != "." => {
            let resolved = inside(&root, p)?;
            let rel = rel_slash(&root, &resolved).unwrap_or_default();
            Some((rel, resolved.is_file()))
        }
        _ => None,
    };

    let (index, _) = load_or_refresh(&root)?;

    let target_files: Vec<&str> = index
        .files
        .iter()
        .map(|f| f.path.as_str())
        .filter(|rel| match &scope_rel {
            None => true,
            Some((prefix, true)) => *rel == prefix.as_str(),
            Some((prefix, false)) => {
                prefix.is_empty()
                    || *rel == prefix.as_str()
                    || rel.starts_with(&format!("{prefix}/"))
            }
        })
        .collect();

    #[derive(Clone)]
    struct SearchHit {
        file: String,
        line: usize,
        text: String,
        before: Option<String>,
        after: Option<String>,
    }

    let workers = worker_count().min(target_files.len()).max(1);
    let next_idx = AtomicUsize::new(0);
    let total_matches = AtomicUsize::new(0);
    let collected: Mutex<Vec<SearchHit>> = Mutex::new(Vec::new());

    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                let mut local = Vec::new();
                loop {
                    let i = next_idx.fetch_add(1, Ordering::Relaxed);
                    if i >= target_files.len() {
                        break;
                    }
                    let rel = target_files[i];
                    let full = root.join(rel);
                    let Ok(bytes) = fs::read(&full) else {
                        continue;
                    };
                    if bytes.len() as u64 > MAX_FILE_BYTES {
                        continue;
                    }
                    let text = String::from_utf8_lossy(&bytes);
                    let lines: Vec<&str> = text.lines().collect();
                    for (idx, &ln) in lines.iter().enumerate() {
                        let matched = match &compiled_re {
                            Some(re) => re.is_match(ln),
                            None => ln.contains(pattern),
                        };
                        if matched {
                            let seen = total_matches.fetch_add(1, Ordering::Relaxed);
                            if seen < max_hits * 2 {
                                let before = if idx > 0 {
                                    Some(clip_line(lines[idx - 1]))
                                } else {
                                    None
                                };
                                let after = if idx + 1 < lines.len() {
                                    Some(clip_line(lines[idx + 1]))
                                } else {
                                    None
                                };
                                local.push(SearchHit {
                                    file: rel.to_string(),
                                    line: idx + 1,
                                    text: clip_line(ln),
                                    before,
                                    after,
                                });
                            }
                        }
                    }
                }
                if !local.is_empty() {
                    if let Ok(mut g) = collected.lock() {
                        g.extend(local);
                    }
                }
            });
        }
    });

    let mut all_hits = collected.into_inner().unwrap_or_default();
    all_hits.sort_by(|a, b| a.file.cmp(&b.file).then_with(|| a.line.cmp(&b.line)));
    let total = total_matches.load(Ordering::Relaxed);
    let truncated = total > max_hits;
    all_hits.truncate(max_hits);

    let matches_json: Vec<Value> = all_hits
        .into_iter()
        .map(|h| {
            json!({
                "file": h.file,
                "line": h.line,
                "text": h.text,
                "before": h.before,
                "after": h.after,
            })
        })
        .collect();

    Ok(json!({
        "ok": true,
        "pattern": pattern,
        "regex": use_regex,
        "matches": matches_json,
        "total": total,
        "truncated": truncated,
    }))
}

// ---------------- 5. uses ----------------

/// The defined names closest to one nobody defines: one or two letters off, swapped letters count once, case is ignored.
fn nearest(index: &crate::cache::ProjectIndex, name: &str) -> Vec<Value> {
    let want: Vec<char> = name.to_lowercase().chars().collect();
    let most = if want.len() > 5 { 2 } else { 1 };
    let mut hits: Vec<(usize, &str, &str, u32)> = Vec::new();
    for f in &index.files {
        for d in &f.defs {
            let has: Vec<char> = d.name.to_lowercase().chars().collect();
            if has.len().abs_diff(want.len()) <= most && has.len() > 1 {
                let far = apart(&want, &has);
                if far <= most {
                    hits.push((far, &d.name, &f.path, d.line));
                }
            }
        }
    }
    hits.sort_unstable();
    let mut seen = HashSet::new();
    hits.retain(|h| seen.insert((h.1, h.2)));
    hits.truncate(5);
    hits.into_iter().map(|(far, n, file, line)| json!({ "name": n, "file": file, "line": line, "distance": far })).collect()
}

/// Edit distance with neighbours swapped as one step (optimal string alignment).
fn apart(a: &[char], b: &[char]) -> usize {
    let mut rows = vec![(0..=b.len()).collect::<Vec<usize>>()];
    for i in 1..=a.len() {
        let mut row = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            let up = &rows[i - 1];
            row[j] = (up[j] + 1).min(row[j - 1] + 1).min(up[j - 1] + usize::from(a[i - 1] != b[j - 1]));
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                row[j] = row[j].min(rows[i - 2][j - 2] + 1);
            }
        }
        rows.push(row);
    }
    rows[a.len()][b.len()]
}

fn op_uses(args: &Value) -> Result<Value, String> {
    let root = get_root(args)?;
    let name = args
        .get("name")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "missing required field 'name'".to_string())?;

    let (index, _) = load_or_refresh(&root)?;

    let mut definitions = Vec::new();
    let mut def_lines_by_file: HashMap<&str, HashSet<u32>> = HashMap::new();

    for f in &index.files {
        for d in &f.defs {
            if d.name == name {
                definitions.push(json!({
                    "file": f.path,
                    "line": d.line,
                    "kind": d.kind,
                    "sure": d.sure,
                    "sig": d.sig,
                }));
                def_lines_by_file
                    .entry(f.path.as_str())
                    .or_default()
                    .insert(d.line);
            }
        }
    }

    let near = if definitions.is_empty() { nearest(&index, name) } else { Vec::new() };

    let mut uses_list = Vec::new();
    let target_sym_id = index.sym_id(name);
    for f in &index.files {
        let Some(lines) = target_sym_id.and_then(|id| f.get_use(id)) else {
            continue;
        };
        let def_lines = def_lines_by_file.get(f.path.as_str());
        let use_lines: Vec<u32> = lines
            .iter()
            .copied()
            .filter(|ln| !def_lines.is_some_and(|s| s.contains(ln)))
            .collect();
        if use_lines.is_empty() {
            continue;
        }
        let raw_text = fs::read_to_string(root.join(&f.path)).unwrap_or_default();
        let src_lines: Vec<&str> = raw_text.lines().collect();
        for ln in use_lines {
            let text = src_lines
                .get(ln.saturating_sub(1) as usize)
                .copied()
                .map(clip_line)
                .unwrap_or_default();
            uses_list.push(json!({
                "file": f.path,
                "line": ln,
                "text": text,
            }));
        }
    }

    let max_uses = args
        .get("max")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize);
    let total_uses = uses_list.len();
    let truncated = max_uses.is_some_and(|m| total_uses > m);
    if let Some(m) = max_uses {
        uses_list.truncate(m);
    }

    Ok(json!({
        "ok": true,
        "name": name,
        "definitions": definitions,
        "near": near,
        "uses": uses_list,
        "total_uses": total_uses,
        "total": total_uses,
        "truncated": truncated,
    }))
}

// ---------------- 6. impact ----------------

fn op_impact(args: &Value) -> Result<Value, String> {
    let root = get_root(args)?;
    let raw_files = string_or_array(args.get("files"));
    if raw_files.is_empty() {
        return Err("missing required field 'files'".to_string());
    }

    let mut seed_rels = Vec::new();
    for raw in &raw_files {
        let resolved = inside(&root, raw)?;
        let rel = rel_slash(&root, &resolved)
            .ok_or_else(|| format!("outside the project folder: {raw}"))?;
        if !seed_rels.contains(&rel) {
            seed_rels.push(rel);
        }
    }

    let (index, _) = load_or_refresh(&root)?;
    let path_to_idx: HashMap<&str, usize> = index
        .files
        .iter()
        .enumerate()
        .map(|(i, f)| (f.path.as_str(), i))
        .collect();

    let mut seed_idxs = Vec::new();
    for rel in &seed_rels {
        if let Some(&idx) = path_to_idx.get(rel.as_str()) {
            seed_idxs.push(idx);
        }
    }

    let graph = UseGraph::build(&index);
    let impact = graph.impact(&seed_idxs);
    let direct_raw = impact.direct;
    let trans_raw = impact.transitive;

    let mut direct_json = Vec::new();
    let mut tests_json = Vec::new();
    let mut seen_tests = HashSet::new();

    for (idx, why, reasons) in direct_raw {
        let path = &index.files[idx].path;
        let reason_str = reasons.join("; ");
        direct_json.push(json!({
            "file": path,
            "why": why,
            "reason": reason_str,
        }));
        if is_test_path(path) && seen_tests.insert(path.clone()) {
            tests_json.push(json!({
                "file": path,
                "kind": "direct",
                "why": why,
                "reason": reason_str,
            }));
        }
    }

    let mut trans_json = Vec::new();
    for (idx, via_idx, depth, why) in trans_raw {
        let path = &index.files[idx].path;
        let via = &index.files[via_idx].path;
        trans_json.push(json!({
            "file": path,
            "via": via,
            "depth": depth,
            "why": why,
        }));
        if is_test_path(path) && seen_tests.insert(path.clone()) {
            tests_json.push(json!({
                "file": path,
                "kind": "transitive",
                "via": via,
                "depth": depth,
                "why": why,
            }));
        }
    }

    let max_items = args
        .get("max")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize);
    let total_impacted = direct_json.len() + trans_json.len();
    let total_tests = tests_json.len();
    let truncated = max_items.is_some_and(|m| total_impacted > m || total_tests > m);
    if let Some(m) = max_items {
        if direct_json.len() >= m {
            direct_json.truncate(m);
            trans_json.clear();
        } else {
            let rem = m - direct_json.len();
            trans_json.truncate(rem);
        }
        tests_json.truncate(m);
    }

    Ok(json!({
        "ok": true,
        "files": seed_rels,
        "direct": direct_json,
        "transitive": trans_json,
        "tests": tests_json,
        "total": total_impacted,
        "truncated": truncated,
    }))
}


// ---------------- 7. edges ----------------

fn op_edges(args: &Value) -> Result<Value, String> {
    let root = get_root(args)?;
    let level = args
        .get("level")
        .and_then(|v| v.as_str())
        .unwrap_or("file")
        .trim()
        .to_ascii_lowercase();
    if level != "file" && level != "folder" {
        return Err(format!(
            "invalid level '{level}'; expected 'file' or 'folder'"
        ));
    }

    let focus = string_or_array(args.get("focus"));
    let max_edges = args
        .get("max")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .unwrap_or(200)
        .clamp(1, 10_000);

    let (index, _) = load_or_refresh(&root)?;
    let graph = UseGraph::build(&index);

    let no_tests = args.get("tests").and_then(|v| v.as_bool()) == Some(false);
    let node_key = |path: &str| -> String {
        if level == "folder" {
            let dir = crate::path::folder_of(path);
            if dir.is_empty() {
                ".".to_string()
            } else {
                dir.to_string()
            }
        } else {
            path.to_string()
        }
    };

    #[derive(Default)]
    struct NodeAgg {
        files: usize,
        lines: u64,
        defs: usize,
    }
    let mut node_stats: HashMap<String, NodeAgg> = HashMap::new();
    for f in &index.files {
        if f.lang.is_none() {
            continue;
        }
        let k = node_key(&f.path);
        let st = node_stats.entry(k).or_default();
        st.files += 1;
        st.lines += u64::from(f.lines);
        st.defs += f.defs.len();
    }

    #[derive(Default)]
    struct EdgeAgg {
        weight: f64,
        imports: usize,
        uses: usize,
        names: Vec<String>,
    }

    let mut agg: HashMap<(String, String), EdgeAgg> = HashMap::new();
    for (u, edges) in graph.out_edges.iter().enumerate() {
        if no_tests && crate::path::is_test_or_mock_path(&index.files[u].path) {
            continue;
        }
        let from_k = node_key(&index.files[u].path);
        for &(v, w) in edges {
            if no_tests && crate::path::is_test_or_mock_path(&index.files[v].path) {
                continue;
            }
            let to_k = node_key(&index.files[v].path);
            if from_k == to_k {
                continue;
            }
            let is_imp = graph.import_targets[u].contains(&v);
            let e = agg.entry((from_k.clone(), to_k)).or_default();
            if let Ok(at) = graph.in_edges[v].binary_search_by_key(&u, |x| x.0) {
                for name in graph.in_edges[v][at].2.iter().filter_map(|r| r.strip_prefix("uses ")) {
                    if e.names.len() < 4 && !e.names.iter().any(|n| n == name) {
                        e.names.push(name.to_string());
                    }
                }
            }
            e.weight += w;
            if is_imp {
                e.imports += 1;
                if w > 3.01 {
                    e.uses += 1;
                }
            } else {
                e.uses += 1;
            }
        }
    }

    let focus_lower: Vec<String> = focus
        .iter()
        .map(|s| s.trim().trim_start_matches("./").to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let matches_focus = |id: &str| -> bool {
        if focus_lower.is_empty() {
            return false;
        }
        let low = id.to_ascii_lowercase();
        focus_lower
            .iter()
            .any(|q| low == *q || low.contains(q.as_str()) || q.starts_with(&format!("{low}/")))
    };

    struct EdgeRow {
        from: String,
        to: String,
        weight: f64,
        in_focus: bool,
        imports: usize,
        uses: usize,
        names: Vec<String>,
    }

    let mut rows: Vec<EdgeRow> = agg
        .into_iter()
        .map(|((from, to), e)| {
            let in_focus = matches_focus(&from) || matches_focus(&to);
            EdgeRow {
                from,
                to,
                weight: e.weight,
                in_focus,
                imports: e.imports,
                uses: e.uses,
                names: e.names,
            }
        })
        .collect();

    rows.sort_by(|a, b| {
        b.in_focus
            .cmp(&a.in_focus)
            .then_with(|| b.weight.total_cmp(&a.weight))
            .then_with(|| a.from.cmp(&b.from))
            .then_with(|| a.to.cmp(&b.to))
    });

    let total = rows.len();
    let truncated = total > max_edges;
    rows.truncate(max_edges);

    let mut active_nodes: HashSet<String> = HashSet::new();
    let edges_json: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            active_nodes.insert(r.from.clone());
            active_nodes.insert(r.to.clone());
            let mut kinds = Vec::new();
            if r.imports > 0 {
                kinds.push("import");
            }
            if r.uses > 0 {
                kinds.push("use");
            }
            json!({
                "from": r.from,
                "to": r.to,
                "weight": (r.weight * 100.0).round() / 100.0,
                "imports": r.imports,
                "uses": r.uses,
                "kinds": kinds,
                "names": r.names,
            })
        })
        .collect();

    let mut node_ids: Vec<String> = active_nodes.into_iter().collect();
    node_ids.sort();
    let nodes_json: Vec<Value> = node_ids
        .into_iter()
        .map(|id| {
            let st = node_stats.get(&id);
            json!({
                "id": id,
                "files": st.map_or(0, |s| s.files),
                "lines": st.map_or(0, |s| s.lines),
                "defs": st.map_or(0, |s| s.defs),
            })
        })
        .collect();

    Ok(json!({
        "ok": true,
        "level": level,
        "nodes": nodes_json,
        "edges": edges_json,
        "total": total,
        "truncated": truncated,
    }))
}

// ---------------- Helpers ----------------

/// Splits an identifier on camelCase, PascalCase, snake_case, kebab-case, and digit transitions.
pub fn split_ident(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let chars: Vec<char> = s.chars().collect();
    let mut cur = String::new();

    for i in 0..chars.len() {
        let c = chars[i];
        if !c.is_alphanumeric() {
            if !cur.is_empty() {
                out.push(cur.to_ascii_lowercase());
                cur.clear();
            }
            continue;
        }
        if !cur.is_empty() {
            let prev = chars[i - 1];
            let next_is_lower = chars.get(i + 1).is_some_and(|nc| nc.is_lowercase());
            let camel_boundary = prev.is_lowercase() && c.is_uppercase();
            let acronym_boundary = prev.is_uppercase() && c.is_uppercase() && next_is_lower;
            if camel_boundary || acronym_boundary {
                out.push(cur.to_ascii_lowercase());
                cur.clear();
            }
        }
        cur.push(c);
    }
    if !cur.is_empty() {
        out.push(cur.to_ascii_lowercase());
    }
    out
}

fn split_path(path: &str) -> Vec<String> {
    let mut out = Vec::new();
    for seg in path.split(['/', '.', '_', '-']) {
        for tok in split_ident(seg) {
            if tok.len() >= 2 {
                out.push(tok);
            }
        }
    }
    out
}

fn clip_line(s: &str) -> String {
    let trimmed = s.trim_end_matches(['\r', '\n']);
    if trimmed.len() <= 200 {
        trimmed.to_string()
    } else {
        let mut end = 200;
        while end > 0 && !trimmed.is_char_boundary(end) {
            end -= 1;
        }
        format!("{}...", &trimmed[..end])
    }
}

fn clip_sig(s: &str, max: usize) -> String {
    if s.len() <= max {
        s.to_string()
    } else {
        let mut end = max;
        while end > 0 && !s.is_char_boundary(end) {
            end -= 1;
        }
        format!("{}...", &s[..end])
    }
}
