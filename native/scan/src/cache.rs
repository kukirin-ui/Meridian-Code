//! Parallel project walker, incremental index builder, and compact binary disk cache.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;

use crate::affinity::worker_count;
use crate::gitignore::GitIgnore;
use crate::lang::Lang;
use crate::parse::{parse_source, Def, Reach};
use crate::path::{is_skipped_dir, resolve_inside};

pub const CACHE_MAGIC: &[u8; 4] = b"MSCN";
pub const INDEX_VERSION: u8 = 5;
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
const BINARY_CHECK_BYTES: usize = 8192;

#[derive(Clone, Debug)]
pub struct UseSpan {
    pub sym_id: u32,
    pub start: u32,
    pub len: u32,
    /// the file's own name (`ParsedFile::own`): it does not speak of another file's
    pub own: bool,
}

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
    /// Compact flat representation of identifier uses: each span indexes into `ProjectIndex::sym_table`
    /// and slices into `use_lines`. Eliminates per-symbol String/Vec heap allocations.
    pub use_spans: Vec<UseSpan>,
    pub use_lines: Vec<u32>,
}

impl FileEntry {
    pub fn get_use(&self, sym_id: u32) -> Option<&[u32]> {
        self.use_spans
            .binary_search_by_key(&sym_id, |s| s.sym_id)
            .ok()
            .map(|i| {
                let sp = &self.use_spans[i];
                let s = sp.start as usize;
                let e = s + sp.len as usize;
                &self.use_lines[s..e]
            })
    }

    pub fn own_name(&self, sym_id: u32) -> bool {
        self.use_spans.binary_search_by_key(&sym_id, |s| s.sym_id).is_ok_and(|i| self.use_spans[i].own)
    }

    pub fn has_use(&self, sym_id: u32) -> bool {
        self.use_spans
            .binary_search_by_key(&sym_id, |s| s.sym_id)
            .is_ok()
    }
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
    pub version: u8,
    pub root: String,
    /// Interned identifier names referenced by `FileEntry::use_spans`.
    pub sym_table: Vec<String>,
    pub files: Vec<FileEntry>,
    pub skipped: Vec<SkippedEntry>,
}

impl ProjectIndex {
    pub fn sym_id(&self, name: &str) -> Option<u32> {
        self.sym_table
            .iter()
            .position(|s| s == name)
            .map(|i| i as u32)
    }

    pub fn sym_name(&self, id: u32) -> &str {
        self.sym_table
            .get(id as usize)
            .map(|s| s.as_str())
            .unwrap_or("")
    }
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

struct ParsedFresh {
    path: String,
    lang: Option<String>,
    size: u64,
    mtime_sec: i64,
    mtime_nsec: u32,
    lines: u32,
    defs: Vec<Def>,
    imports: Vec<String>,
    uses: Vec<(String, Vec<u32>)>,
    own: HashSet<String>,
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

    // Run cache decode and filesystem walk in parallel to minimize latency
    let (loaded, discovered) = std::thread::scope(|scope| {
        let h_cache = scope.spawn(|| load_cache(&cache_file, &root_str));
        let h_walk = scope.spawn(|| walk_project(root));
        (
            h_cache.join().ok().flatten(),
            h_walk.join().unwrap_or_default(),
        )
    });

    let (mut sym_table, mut old_files, mut old_skipped, rebuilt) = match loaded {
        Some(idx) => {
            let mut f_map: HashMap<String, FileEntry> = HashMap::with_capacity(idx.files.len());
            for f in idx.files {
                f_map.insert(f.path.clone(), f);
            }
            let mut s_map: HashMap<String, SkippedEntry> = HashMap::with_capacity(idx.skipped.len());
            for s in idx.skipped {
                s_map.insert(s.path.clone(), s);
            }
            (idx.sym_table, f_map, s_map, false)
        }
        None => (Vec::new(), HashMap::new(), HashMap::new(), true),
    };

    let old_file_len = old_files.len();
    let old_skip_len = old_skipped.len();

    let mut kept_files = Vec::with_capacity(discovered.len());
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
        if let Some(old) = old_files.remove(&item.rel) {
            if old.size == item.size
                && old.mtime_sec == item.mtime_sec
                && old.mtime_nsec == item.mtime_nsec
            {
                kept_files.push(old);
                continue;
            }
        }
        if let Some(old_s) = old_skipped.remove(&item.rel) {
            if old_s.size == item.size
                && old_s.mtime_sec == item.mtime_sec
                && old_s.mtime_nsec == item.mtime_nsec
            {
                kept_skipped.push(old_s);
                continue;
            }
        }
        to_read.push(item);
    }

    let cached_count = kept_files.len();
    let refreshed_count = to_read.len();
    let need_save = rebuilt
        || refreshed_count > 0
        || kept_files.len() != old_file_len
        || kept_skipped.len() != old_skip_len;

    if !to_read.is_empty() {
        let workers = worker_count().min(to_read.len()).max(1);
        let next_idx = AtomicUsize::new(0);
        let out_files: Mutex<Vec<ParsedFresh>> = Mutex::new(Vec::new());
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

        // Intern new symbols into sym_table
        let mut sym_map: HashMap<String, u32> = HashMap::with_capacity(sym_table.len() + 256);
        for (i, s) in sym_table.iter().enumerate() {
            sym_map.insert(s.clone(), i as u32);
        }

        if let Ok(fresh_list) = out_files.into_inner() {
            for pf in fresh_list {
                let mut use_spans = Vec::with_capacity(pf.uses.len());
                let total_lines: usize = pf.uses.iter().map(|(_, l)| l.len()).sum();
                let mut use_lines = Vec::with_capacity(total_lines);
                for (sym, lns) in pf.uses {
                    let own = pf.own.contains(&sym);
                    let sym_id = if let Some(&id) = sym_map.get(&sym) {
                        id
                    } else {
                        let id = sym_table.len() as u32;
                        sym_table.push(sym.clone());
                        sym_map.insert(sym, id);
                        id
                    };
                    let start = use_lines.len() as u32;
                    let len = lns.len() as u32;
                    use_lines.extend_from_slice(&lns);
                    use_spans.push(UseSpan { sym_id, start, len, own });
                }
                use_spans.sort_unstable_by_key(|s| s.sym_id);
                kept_files.push(FileEntry {
                    path: pf.path,
                    lang: pf.lang,
                    size: pf.size,
                    mtime_sec: pf.mtime_sec,
                    mtime_nsec: pf.mtime_nsec,
                    lines: pf.lines,
                    defs: pf.defs,
                    imports: pf.imports,
                    use_spans,
                    use_lines,
                });
            }
        }
        if let Ok(mut v) = out_skipped.into_inner() {
            kept_skipped.append(&mut v);
        }
    }

    // always: the walk's own order is the file system's, and the same question must get the same answer
    kept_files.sort_unstable_by(|a, b| a.path.cmp(&b.path));
    kept_skipped.sort_unstable_by(|a, b| a.path.cmp(&b.path));

    let index = ProjectIndex {
        version: INDEX_VERSION,
        root: root_str,
        sym_table,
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
    Parsed(ParsedFresh),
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

    let (defs, imports, uses, own) = match lang {
        Some(l) => {
            let parsed = parse_source(&text, l);
            let uses_vec: Vec<(String, Vec<u32>)> = parsed.uses.into_iter().collect();
            (parsed.defs, parsed.imports, uses_vec, parsed.own)
        }
        None => (Vec::new(), Vec::new(), Vec::new(), HashSet::new()),
    };

    ReadOutcome::Parsed(ParsedFresh {
        path: item.rel.clone(),
        lang: lang.map(|l| l.as_str().to_string()),
        size: item.size,
        mtime_sec: item.mtime_sec,
        mtime_nsec: item.mtime_nsec,
        lines,
        defs,
        imports,
        uses,
        own,
    })
}

/// Walks the project tree, skipping SKIP_DIRS, hidden dirs, .gitignore matches, and out-of-root symlinks.
fn walk_project(root: &Path) -> Vec<WalkItem> {
    let mut items = Vec::with_capacity(512);
    let mut visited_dirs: HashSet<PathBuf> = HashSet::new();
    visited_dirs.insert(root.to_path_buf());

    let mut root_ignore = GitIgnore::new();
    root_ignore.load_dir(root, "");

    let mut stack: Vec<(PathBuf, String, Arc<GitIgnore>)> =
        vec![(root.to_path_buf(), String::new(), Arc::new(root_ignore))];

    while let Some((dir_abs, dir_rel, ignore)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&dir_abs) else {
            continue;
        };

        for entry in rd.flatten() {
            let name_os = entry.file_name();
            let name = name_os.to_string_lossy();
            let Ok(ft) = entry.file_type() else {
                continue;
            };

            let is_sym = ft.is_symlink();
            if !is_sym && ft.is_dir() && is_skipped_dir(&name) {
                continue;
            }

            let rel = if dir_rel.is_empty() {
                name.into_owned()
            } else {
                let mut s = String::with_capacity(dir_rel.len() + 1 + name.len());
                s.push_str(&dir_rel);
                s.push('/');
                s.push_str(&name);
                s
            };

            let path = entry.path();

            if is_sym {
                let Some(canon) = resolve_inside(root, &path) else {
                    continue;
                };
                let Ok(md) = fs::metadata(&canon) else {
                    continue;
                };
                if md.is_dir() {
                    let fname = entry.file_name();
                    let fname_s = fname.to_string_lossy();
                    if is_skipped_dir(&fname_s) || ignore.is_ignored(&rel, true) {
                        continue;
                    }
                    if !visited_dirs.insert(canon.clone()) {
                        continue;
                    }
                    let child_ignore = if canon.join(".gitignore").is_file() {
                        let mut ci = (*ignore).clone();
                        ci.load_dir(&canon, &rel);
                        Arc::new(ci)
                    } else {
                        Arc::clone(&ignore)
                    };
                    stack.push((canon, rel, child_ignore));
                } else if md.is_file() {
                    if ignore.is_ignored(&rel, false) {
                        continue;
                    }
                    let (mtime_sec, mtime_nsec) = mtime_parts(&md);
                    items.push(WalkItem {
                        rel,
                        abs: canon,
                        size: md.len(),
                        mtime_sec,
                        mtime_nsec,
                    });
                }
            } else if ft.is_dir() {
                if ignore.is_ignored(&rel, true) {
                    continue;
                }
                if !visited_dirs.insert(path.clone()) {
                    continue;
                }
                let child_ignore = if path.join(".gitignore").is_file() {
                    let mut ci = (*ignore).clone();
                    ci.load_dir(&path, &rel);
                    Arc::new(ci)
                } else {
                    Arc::clone(&ignore)
                };
                stack.push((path, rel, child_ignore));
            } else if ft.is_file() {
                if ignore.is_ignored(&rel, false) {
                    continue;
                }
                let Ok(md) = entry.metadata() else {
                    continue;
                };
                let (mtime_sec, mtime_nsec) = mtime_parts(&md);
                items.push(WalkItem {
                    rel,
                    abs: path,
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

// ---------------- Compact Binary Cache Writer & Reader ----------------

const MAX_TABLE_LEN: usize = 2_000_000;
const MAX_FILES_LEN: usize = 1_000_000;
const MAX_STR_LEN: usize = 16 * 1024 * 1024;

struct BinWriter {
    buf: Vec<u8>,
}

impl BinWriter {
    fn with_capacity(cap: usize) -> Self {
        Self {
            buf: Vec::with_capacity(cap),
        }
    }

    fn write_u8(&mut self, v: u8) {
        self.buf.push(v);
    }

    fn write_u32_le(&mut self, v: u32) {
        self.buf.extend_from_slice(&v.to_le_bytes());
    }

    fn write_u64_le(&mut self, v: u64) {
        self.buf.extend_from_slice(&v.to_le_bytes());
    }

    fn write_i64_le(&mut self, v: i64) {
        self.buf.extend_from_slice(&v.to_le_bytes());
    }

    fn write_varint(&mut self, mut v: u64) {
        while v >= 0x80 {
            self.buf.push((v as u8) | 0x80);
            v >>= 7;
        }
        self.buf.push(v as u8);
    }

    fn write_str(&mut self, s: &str) {
        self.write_varint(s.len() as u64);
        self.buf.extend_from_slice(s.as_bytes());
    }
}

struct BinReader<'a> {
    buf: &'a [u8],
    pos: usize,
}

impl<'a> BinReader<'a> {
    fn new(buf: &'a [u8]) -> Self {
        Self { buf, pos: 0 }
    }

    fn remaining(&self) -> usize {
        self.buf.len().saturating_sub(self.pos)
    }

    fn read_u8(&mut self) -> Option<u8> {
        let b = *self.buf.get(self.pos)?;
        self.pos += 1;
        Some(b)
    }

    fn read_u32_le(&mut self) -> Option<u32> {
        let end = self.pos.checked_add(4)?;
        if end > self.buf.len() {
            return None;
        }
        let mut arr = [0u8; 4];
        arr.copy_from_slice(&self.buf[self.pos..end]);
        self.pos = end;
        Some(u32::from_le_bytes(arr))
    }

    fn read_u64_le(&mut self) -> Option<u64> {
        let end = self.pos.checked_add(8)?;
        if end > self.buf.len() {
            return None;
        }
        let mut arr = [0u8; 8];
        arr.copy_from_slice(&self.buf[self.pos..end]);
        self.pos = end;
        Some(u64::from_le_bytes(arr))
    }

    fn read_i64_le(&mut self) -> Option<i64> {
        let end = self.pos.checked_add(8)?;
        if end > self.buf.len() {
            return None;
        }
        let mut arr = [0u8; 8];
        arr.copy_from_slice(&self.buf[self.pos..end]);
        self.pos = end;
        Some(i64::from_le_bytes(arr))
    }

    fn read_varint(&mut self) -> Option<u64> {
        let mut out = 0u64;
        let mut shift = 0u32;
        for _ in 0..10 {
            let b = self.read_u8()?;
            let val = u64::from(b & 0x7f);
            if shift >= 64 || (shift == 63 && val > 1) {
                return None;
            }
            out |= val << shift;
            if b & 0x80 == 0 {
                return Some(out);
            }
            shift += 7;
        }
        None
    }

    fn read_usize(&mut self, max: usize) -> Option<usize> {
        let v = self.read_varint()?;
        let n = usize::try_from(v).ok()?;
        if n > max || n > self.remaining() {
            return None;
        }
        Some(n)
    }

    fn read_str(&mut self) -> Option<String> {
        let len = self.read_usize(MAX_STR_LEN)?;
        let end = self.pos.checked_add(len)?;
        if end > self.buf.len() {
            return None;
        }
        let s = std::str::from_utf8(&self.buf[self.pos..end]).ok()?;
        self.pos = end;
        Some(s.to_string())
    }
}

pub fn encode_index(index: &ProjectIndex) -> Vec<u8> {
    let mut payload = BinWriter::with_capacity(index.files.len() * 128 + 4096);
    payload.write_str(&index.root);

    payload.write_varint(index.sym_table.len() as u64);
    for s in &index.sym_table {
        payload.write_str(s);
    }

    payload.write_varint(index.files.len() as u64);
    for f in &index.files {
        payload.write_str(&f.path);
        match &f.lang {
            None => payload.write_u8(0),
            Some(l) => {
                payload.write_u8(1);
                payload.write_str(l);
            }
        }
        payload.write_u64_le(f.size);
        payload.write_i64_le(f.mtime_sec);
        payload.write_u32_le(f.mtime_nsec);
        payload.write_varint(u64::from(f.lines));

        payload.write_varint(f.defs.len() as u64);
        for d in &f.defs {
            payload.write_str(&d.name);
            payload.write_str(&d.kind);
            payload.write_varint(u64::from(d.line));
            payload.write_str(&d.sig);
            payload.write_u8(u8::from(d.sure) | (d.reach as u8) << 1);
        }

        payload.write_varint(f.imports.len() as u64);
        for imp in &f.imports {
            payload.write_str(imp);
        }

        payload.write_varint(f.use_spans.len() as u64);
        payload.write_varint(f.use_lines.len() as u64);
        for sp in &f.use_spans {
            payload.write_varint(u64::from(sp.sym_id));
            payload.write_varint(u64::from(sp.len));
            payload.write_u8(u8::from(sp.own));
            let s = sp.start as usize;
            let e = s + sp.len as usize;
            let mut prev = 0u32;
            for &ln in &f.use_lines[s..e] {
                let delta = ln.saturating_sub(prev);
                payload.write_varint(u64::from(delta));
                prev = ln;
            }
        }
    }

    payload.write_varint(index.skipped.len() as u64);
    for s in &index.skipped {
        payload.write_str(&s.path);
        payload.write_str(&s.why);
        payload.write_u64_le(s.size);
        payload.write_i64_le(s.mtime_sec);
        payload.write_u32_le(s.mtime_nsec);
    }

    let crc = crc32(&payload.buf);
    let mut out = Vec::with_capacity(9 + payload.buf.len());
    out.extend_from_slice(CACHE_MAGIC);
    out.push(index.version);
    out.extend_from_slice(&crc.to_le_bytes());
    out.extend_from_slice(&payload.buf);
    out
}

pub fn decode_index(bytes: &[u8], expected_root: &str) -> Option<ProjectIndex> {
    if bytes.len() < 9 {
        return None;
    }
    if &bytes[0..4] != CACHE_MAGIC {
        return None;
    }
    let version = bytes[4];
    if version != INDEX_VERSION {
        return None;
    }
    let mut crc_arr = [0u8; 4];
    crc_arr.copy_from_slice(&bytes[5..9]);
    let expected_crc = u32::from_le_bytes(crc_arr);
    let payload = &bytes[9..];
    if crc32(payload) != expected_crc {
        return None;
    }

    let mut r = BinReader::new(payload);
    let root = r.read_str()?;
    if root != expected_root {
        return None;
    }

    let sym_len = r.read_usize(MAX_TABLE_LEN)?;
    let mut sym_table = Vec::with_capacity(sym_len);
    for _ in 0..sym_len {
        sym_table.push(r.read_str()?);
    }

    let files_len = r.read_usize(MAX_FILES_LEN)?;
    let mut files = Vec::with_capacity(files_len);
    for _ in 0..files_len {
        let path = r.read_str()?;
        let lang = match r.read_u8()? {
            0 => None,
            1 => Some(r.read_str()?),
            _ => return None,
        };
        let size = r.read_u64_le()?;
        let mtime_sec = r.read_i64_le()?;
        let mtime_nsec = r.read_u32_le()?;
        let lines = u32::try_from(r.read_varint()?).ok()?;

        let defs_len = r.read_usize(MAX_TABLE_LEN)?;
        let mut defs = Vec::with_capacity(defs_len);
        for _ in 0..defs_len {
            let name = r.read_str()?;
            let kind = r.read_str()?;
            let line = u32::try_from(r.read_varint()?).ok()?;
            let sig = r.read_str()?;
            let bits = r.read_u8()?;
            let sure = bits & 1 == 1;
            let reach = match bits >> 1 {
                0 => Reach::File,
                1 => Reach::Import,
                2 => Reach::All,
                _ => return None,
            };
            defs.push(Def {
                name,
                kind,
                line,
                sig,
                sure,
                reach,
            });
        }

        let imp_len = r.read_usize(MAX_TABLE_LEN)?;
        let mut imports = Vec::with_capacity(imp_len);
        for _ in 0..imp_len {
            imports.push(r.read_str()?);
        }

        let spans_len = r.read_usize(MAX_TABLE_LEN)?;
        let total_lines = r.read_usize(MAX_TABLE_LEN)?;
        let mut use_spans = Vec::with_capacity(spans_len);
        let mut use_lines = Vec::with_capacity(total_lines);
        for _ in 0..spans_len {
            let sym_id = u32::try_from(r.read_varint()?).ok()?;
            if (sym_id as usize) >= sym_table.len() {
                return None;
            }
            let lns_len = r.read_usize(MAX_TABLE_LEN)?;
            let own = match r.read_u8()? {
                0 => false,
                1 => true,
                _ => return None,
            };
            let start = use_lines.len() as u32;
            let mut prev = 0u32;
            for _ in 0..lns_len {
                let delta = u32::try_from(r.read_varint()?).ok()?;
                let ln = prev.checked_add(delta)?;
                use_lines.push(ln);
                prev = ln;
            }
            use_spans.push(UseSpan {
                sym_id,
                start,
                len: lns_len as u32,
                own,
            });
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
            use_spans,
            use_lines,
        });
    }

    let skipped_len = r.read_usize(MAX_FILES_LEN)?;
    let mut skipped = Vec::with_capacity(skipped_len);
    for _ in 0..skipped_len {
        let path = r.read_str()?;
        let why = r.read_str()?;
        let size = r.read_u64_le()?;
        let mtime_sec = r.read_i64_le()?;
        let mtime_nsec = r.read_u32_le()?;
        skipped.push(SkippedEntry {
            path,
            why,
            size,
            mtime_sec,
            mtime_nsec,
        });
    }

    if r.remaining() != 0 {
        return None;
    }

    Some(ProjectIndex {
        version,
        root,
        sym_table,
        files,
        skipped,
    })
}

fn load_cache(path: &Path, expected_root: &str) -> Option<ProjectIndex> {
    let bytes = fs::read(path).ok()?;
    decode_index(&bytes, expected_root)
}

fn save_cache_atomic(path: &Path, index: &ProjectIndex) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("cannot create cache dir: {e}"))?;
    }

    let bytes = encode_index(index);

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

/// Fast table-driven IEEE 802.3 CRC32 checksum.
const CRC32_TABLE: [u32; 256] = {
    let mut table = [0u32; 256];
    let mut i = 0;
    while i < 256 {
        let mut c = i as u32;
        let mut k = 0;
        while k < 8 {
            if c & 1 != 0 {
                c = 0xedb8_8320 ^ (c >> 1);
            } else {
                c >>= 1;
            }
            k += 1;
        }
        table[i] = c;
        i += 1;
    }
    table
};

pub fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &b in data {
        crc = CRC32_TABLE[((crc ^ u32::from(b)) & 0xff) as usize] ^ (crc >> 8);
    }
    !crc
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
