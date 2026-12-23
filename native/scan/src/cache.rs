//! Parallel project walker, incremental index builder, and atomic disk cache.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use serde_json::{json, Map, Value};

use crate::affinity::worker_count;
use crate::gitignore::GitIgnore;
use crate::lang::Lang;
use crate::parse::{parse_source, Def};
use crate::path::{is_skipped_dir, rel_slash, resolve_inside};

pub const INDEX_VERSION: u64 = 1;
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
const BINARY_CHECK_BYTES: usize = 8192;

#[derive(Clone, Debug)]
pub struct FileEntry {
    pub path: String,
    pub lang: Option<String>,
    pub size: u64,
    pub mtime_sec: i64,
    pub mtime_nsec: u32,
    pub lines: u32,
    pub defs: Vec<Def>,
    pub imports: Vec<String>,
    pub uses: BTreeMap<String, Vec<u32>>,
}

#[derive(Clone, Debug)]
pub struct SkippedEntry {
    pub path: String,
    pub why: String,
    pub size: u64,
    pub mtime_sec: i64,
    pub mtime_nsec: u32,
}

#[derive(Clone, Debug)]
pub struct ProjectIndex {
    pub version: u64,
    pub root: String,
    pub files: Vec<FileEntry>,
    pub skipped: Vec<SkippedEntry>,
}

#[derive(Clone, Debug)]
pub struct IndexStats {
    pub refreshed: usize,
    pub cached: usize,
    pub rebuilt: bool,
}

#[derive(Clone, Debug)]
struct WalkItem {
    rel: String,
    abs: PathBuf,
    size: u64,
    mtime_sec: i64,
    mtime_nsec: u32,
}

/// Computes the cache file path: `~/.meridian/cache/agent-coder/scan/<sha256-prefix>`.
pub fn cache_path_for(root: &Path) -> PathBuf {
    let base = match std::env::var("HOME") {
        Ok(h) if !h.trim().is_empty() => PathBuf::from(h),
        _ => std::env::temp_dir(),
    };
    let hash = sha256_hex(root.to_string_lossy().as_bytes());
    base.join(".meridian")
        .join("cache")
        .join("agent-coder")
        .join("scan")
        .join(&hash[..32])
}

/// Builds or incrementally refreshes the project index and saves it atomically to cache.
pub fn load_or_refresh(root: &Path) -> Result<(ProjectIndex, IndexStats), String> {
    let root_str = root.to_string_lossy().into_owned();
    let cache_file = cache_path_for(root);

    let (old_files, old_skipped, rebuilt) = match load_cache(&cache_file, &root_str) {
        Some(idx) => {
            let f_map: HashMap<String, FileEntry> =
                idx.files.into_iter().map(|f| (f.path.clone(), f)).collect();
            let s_map: HashMap<String, SkippedEntry> =
                idx.skipped.into_iter().map(|s| (s.path.clone(), s)).collect();
            (f_map, s_map, false)
        }
        None => (HashMap::new(), HashMap::new(), true),
    };

    let discovered = walk_project(root);

    let mut kept_files = Vec::new();
    let mut kept_skipped = Vec::new();
    let mut to_read = Vec::new();

    for item in discovered {
        if item.size > MAX_FILE_BYTES {
            kept_skipped.push(SkippedEntry {
                path: item.rel,
                why: "larger than 4 MB".to_string(),
                size: item.size,
                mtime_sec: item.mtime_sec,
                mtime_nsec: item.mtime_nsec,
            });
            continue;
        }
        if let Some(old) = old_files.get(&item.rel) {
            if old.size == item.size
                && old.mtime_sec == item.mtime_sec
                && old.mtime_nsec == item.mtime_nsec
            {
                kept_files.push(old.clone());
                continue;
            }
        }
        if let Some(old_s) = old_skipped.get(&item.rel) {
            if old_s.size == item.size
                && old_s.mtime_sec == item.mtime_sec
                && old_s.mtime_nsec == item.mtime_nsec
            {
                kept_skipped.push(old_s.clone());
                continue;
            }
        }
        to_read.push(item);
    }

    let cached_count = kept_files.len();
    let refreshed_count = to_read.len();
    let need_save = rebuilt
        || refreshed_count > 0
        || kept_files.len() != old_files.len()
        || kept_skipped.len() != old_skipped.len();

    if !to_read.is_empty() {
        let workers = worker_count().min(to_read.len()).max(1);
        let next_idx = AtomicUsize::new(0);
        let out_files: Mutex<Vec<FileEntry>> = Mutex::new(Vec::new());
        let out_skipped: Mutex<Vec<SkippedEntry>> = Mutex::new(Vec::new());

        std::thread::scope(|scope| {
            for _ in 0..workers {
                scope.spawn(|| {
                    let mut local_files = Vec::new();
                    let mut local_skipped = Vec::new();
                    loop {
                        let idx = next_idx.fetch_add(1, Ordering::Relaxed);
                        if idx >= to_read.len() {
                            break;
                        }
                        let item = &to_read[idx];
                        match read_and_parse(item) {
                            ReadOutcome::Parsed(entry) => local_files.push(entry),
                            ReadOutcome::Skipped(entry) => local_skipped.push(entry),
                        }
                    }
                    if !local_files.is_empty() {
                        if let Ok(mut g) = out_files.lock() {
                            g.extend(local_files);
                        }
                    }
                    if !local_skipped.is_empty() {
                        if let Ok(mut g) = out_skipped.lock() {
                            g.extend(local_skipped);
                        }
                    }
                });
            }
        });

        if let Ok(mut v) = out_files.into_inner() {
            kept_files.append(&mut v);
        }
        if let Ok(mut v) = out_skipped.into_inner() {
            kept_skipped.append(&mut v);
        }
    }

    kept_files.sort_by(|a, b| a.path.cmp(&b.path));
    kept_skipped.sort_by(|a, b| a.path.cmp(&b.path));

    let index = ProjectIndex {
        version: INDEX_VERSION,
        root: root_str,
        files: kept_files,
        skipped: kept_skipped,
    };

    if need_save {
        let _ = save_cache_atomic(&cache_file, &index);
    }

    Ok((
        index,
        IndexStats {
            refreshed: refreshed_count,
            cached: cached_count,
            rebuilt,
        },
    ))
}

enum ReadOutcome {
    Parsed(FileEntry),
    Skipped(SkippedEntry),
}

fn read_and_parse(item: &WalkItem) -> ReadOutcome {
    let mut file = match File::open(&item.abs) {
        Ok(f) => f,
        Err(e) => {
            return ReadOutcome::Skipped(SkippedEntry {
                path: item.rel.clone(),
                why: format!("cannot read: {e}"),
                size: item.size,
                mtime_sec: item.mtime_sec,
                mtime_nsec: item.mtime_nsec,
            });
        }
    };

    let mut buf = Vec::with_capacity((item.size as usize).min(65536));
    if let Err(e) = file.read_to_end(&mut buf) {
        return ReadOutcome::Skipped(SkippedEntry {
            path: item.rel.clone(),
            why: format!("cannot read: {e}"),
            size: item.size,
            mtime_sec: item.mtime_sec,
            mtime_nsec: item.mtime_nsec,
        });
    }

    if buf.len() as u64 > MAX_FILE_BYTES {
        return ReadOutcome::Skipped(SkippedEntry {
            path: item.rel.clone(),
            why: "larger than 4 MB".to_string(),
            size: buf.len() as u64,
            mtime_sec: item.mtime_sec,
            mtime_nsec: item.mtime_nsec,
        });
    }

    let check_len = buf.len().min(BINARY_CHECK_BYTES);
    if buf[..check_len].contains(&0) {
        return ReadOutcome::Skipped(SkippedEntry {
            path: item.rel.clone(),
            why: "binary file".to_string(),
            size: item.size,
            mtime_sec: item.mtime_sec,
            mtime_nsec: item.mtime_nsec,
        });
    }

    let text = String::from_utf8_lossy(&buf);
    let lines = if text.is_empty() {
        0
    } else {
        text.as_bytes().iter().filter(|&&b| b == b'\n').count() as u32
            + u32::from(!text.ends_with('\n'))
    };

    let lang = Lang::from_path(&item.abs).or_else(|| {
        text.lines().next().and_then(Lang::from_shebang)
    });

    let (defs, imports, uses) = match lang {
        Some(l) => {
            let parsed = parse_source(&text, l);
            (parsed.defs, parsed.imports, parsed.uses)
        }
        None => (Vec::new(), Vec::new(), BTreeMap::new()),
    };

    ReadOutcome::Parsed(FileEntry {
        path: item.rel.clone(),
        lang: lang.map(|l| l.as_str().to_string()),
        size: item.size,
        mtime_sec: item.mtime_sec,
        mtime_nsec: item.mtime_nsec,
        lines,
        defs,
        imports,
        uses,
    })
}

/// Walks the project tree, skipping SKIP_DIRS, hidden dirs, .gitignore matches, and out-of-root symlinks.
fn walk_project(root: &Path) -> Vec<WalkItem> {
    let mut items = Vec::new();
    let mut visited_dirs: HashSet<PathBuf> = HashSet::new();
    visited_dirs.insert(root.to_path_buf());

    let mut root_ignore = GitIgnore::new();
    root_ignore.load_dir(root, "");

    let mut stack: Vec<(PathBuf, String, GitIgnore)> = vec![(root.to_path_buf(), String::new(), root_ignore)];

    while let Some((dir_abs, dir_rel, ignore)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&dir_abs) else {
            continue;
        };
        let mut entries: Vec<fs::DirEntry> = rd.flatten().collect();
        entries.sort_by_key(|e| e.file_name());

        for entry in entries {
            let name_os = entry.file_name();
            let name = name_os.to_string_lossy();
            let path = entry.path();
            let Ok(ft) = entry.file_type() else {
                continue;
            };

            let rel = if dir_rel.is_empty() {
                name.to_string()
            } else {
                format!("{dir_rel}/{name}")
            };

            // Resolve symlinks and ensure target stays strictly inside root
            let (canon, is_dir, is_file) = if ft.is_symlink() {
                let Some(c) = resolve_inside(root, &path) else {
                    continue;
                };
                let Ok(md) = fs::metadata(&c) else {
                    continue;
                };
                (c, md.is_dir(), md.is_file())
            } else {
                (path.clone(), ft.is_dir(), ft.is_file())
            };

            if is_dir {
                if is_skipped_dir(&name) || ignore.is_ignored(&rel, true) {
                    continue;
                }
                if !visited_dirs.insert(canon.clone()) {
                    continue;
                }
                let mut child_ignore = ignore.clone();
                child_ignore.load_dir(&canon, &rel);
                stack.push((canon, rel, child_ignore));
            } else if is_file {
                if ignore.is_ignored(&rel, false) {
                    continue;
                }
                // Recompute canonical rel for symlinked files or keep logical rel (inside root)
                let Ok(md) = fs::metadata(&canon) else {
                    continue;
                };
                let (mtime_sec, mtime_nsec) = mtime_parts(&md);
                // Ensure the path string is clean relative to root
                let clean_rel = if ft.is_symlink() {
                    rel
                } else {
                    rel_slash(root, &canon).unwrap_or(rel)
                };
                items.push(WalkItem {
                    rel: clean_rel,
                    abs: canon,
                    size: md.len(),
                    mtime_sec,
                    mtime_nsec,
                });
            }
        }
    }

    items
}

fn mtime_parts(md: &fs::Metadata) -> (i64, u32) {
    match md.modified() {
        Ok(t) => match t.duration_since(UNIX_EPOCH) {
            Ok(d) => (d.as_secs() as i64, d.subsec_nanos()),
            Err(e) => {
                let d = e.duration();
                (-(d.as_secs() as i64), d.subsec_nanos())
            }
        },
        Err(_) => (0, 0),
    }
}

// ---------------- Cache Serialization (serde_json::Value) ----------------

fn load_cache(path: &Path, expected_root: &str) -> Option<ProjectIndex> {
    let bytes = fs::read(path).ok()?;
    let val: Value = serde_json::from_slice(&bytes).ok()?;
    let obj = val.as_object()?;
    let version = obj.get("version")?.as_u64()?;
    if version != INDEX_VERSION {
        return None;
    }
    let root = obj.get("root")?.as_str()?;
    if root != expected_root {
        return None;
    }

    let files_arr = obj.get("files")?.as_array()?;
    let mut files = Vec::with_capacity(files_arr.len());
    for fv in files_arr {
        let fo = fv.as_object()?;
        let path = fo.get("path")?.as_str()?.to_string();
        let lang = fo.get("lang").and_then(|v| v.as_str()).map(|s| s.to_string());
        let size = fo.get("size")?.as_u64()?;
        let mtime_sec = fo.get("mtime_sec")?.as_i64()?;
        let mtime_nsec = fo.get("mtime_nsec")?.as_u64()? as u32;
        let lines = fo.get("lines")?.as_u64()? as u32;

        let mut defs = Vec::new();
        if let Some(da) = fo.get("defs").and_then(|v| v.as_array()) {
            for dv in da {
                let do_ = dv.as_object()?;
                defs.push(Def {
                    name: do_.get("name")?.as_str()?.to_string(),
                    kind: do_.get("kind")?.as_str()?.to_string(),
                    line: do_.get("line")?.as_u64()? as u32,
                    sig: do_.get("sig")?.as_str()?.to_string(),
                    sure: do_.get("sure")?.as_bool()?,
                });
            }
        }

        let mut imports = Vec::new();
        if let Some(ia) = fo.get("imports").and_then(|v| v.as_array()) {
            for iv in ia {
                imports.push(iv.as_str()?.to_string());
            }
        }

        let mut uses = BTreeMap::new();
        if let Some(uo) = fo.get("uses").and_then(|v| v.as_object()) {
            for (k, v) in uo {
                let arr = v.as_array()?;
                let mut lns = Vec::with_capacity(arr.len());
                for lv in arr {
                    lns.push(lv.as_u64()? as u32);
                }
                uses.insert(k.clone(), lns);
            }
        }

        files.push(FileEntry {
            path,
            lang,
            size,
            mtime_sec,
            mtime_nsec,
            lines,
            defs,
            imports,
            uses,
        });
    }

    let skipped_arr = obj.get("skipped")?.as_array()?;
    let mut skipped = Vec::with_capacity(skipped_arr.len());
    for sv in skipped_arr {
        let so = sv.as_object()?;
        skipped.push(SkippedEntry {
            path: so.get("path")?.as_str()?.to_string(),
            why: so.get("why")?.as_str()?.to_string(),
            size: so.get("size")?.as_u64()?,
            mtime_sec: so.get("mtime_sec")?.as_i64()?,
            mtime_nsec: so.get("mtime_nsec")?.as_u64()? as u32,
        });
    }

    Some(ProjectIndex {
        version,
        root: root.to_string(),
        files,
        skipped,
    })
}

fn save_cache_atomic(path: &Path, index: &ProjectIndex) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("cannot create cache dir: {e}"))?;
    }

    let files_val: Vec<Value> = index
        .files
        .iter()
        .map(|f| {
            let defs: Vec<Value> = f
                .defs
                .iter()
                .map(|d| {
                    json!({
                        "name": d.name,
                        "kind": d.kind,
                        "line": d.line,
                        "sig": d.sig,
                        "sure": d.sure,
                    })
                })
                .collect();
            let mut uses_map = Map::new();
            for (k, v) in &f.uses {
                uses_map.insert(k.clone(), json!(v));
            }
            json!({
                "path": f.path,
                "lang": f.lang,
                "size": f.size,
                "mtime_sec": f.mtime_sec,
                "mtime_nsec": f.mtime_nsec,
                "lines": f.lines,
                "defs": defs,
                "imports": f.imports,
                "uses": Value::Object(uses_map),
            })
        })
        .collect();

    let skipped_val: Vec<Value> = index
        .skipped
        .iter()
        .map(|s| {
            json!({
                "path": s.path,
                "why": s.why,
                "size": s.size,
                "mtime_sec": s.mtime_sec,
                "mtime_nsec": s.mtime_nsec,
            })
        })
        .collect();

    let payload = json!({
        "version": index.version,
        "root": index.root,
        "files": files_val,
        "skipped": skipped_val,
    });

    let bytes = serde_json::to_vec(&payload).map_err(|e| format!("serialize cache: {e}"))?;

    let pid = std::process::id();
    let tmp_name = format!(
        ".{}.tmp.{}.{}",
        path.file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("index"),
        pid,
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.subsec_nanos())
            .unwrap_or(0)
    );
    let tmp_path = path.with_file_name(tmp_name);

    let mut f = File::create(&tmp_path).map_err(|e| format!("create temp cache: {e}"))?;
    f.write_all(&bytes)
        .map_err(|e| format!("write temp cache: {e}"))?;
    f.sync_all().ok();
    drop(f);

    fs::rename(&tmp_path, path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("rename cache: {e}")
    })
}

// ---------------- Pure-Rust SHA-256 ----------------

fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];

    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[4 * i],
                chunk[4 * i + 1],
                chunk[4 * i + 2],
                chunk[4 * i + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{word:08x}"));
    }
    out
}
