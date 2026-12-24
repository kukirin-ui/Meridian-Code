//! Atomic undo snapshot storage and verified restore (pure std SHA-256 + base64).

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::path::{rel_slash, safe_inside};

static ID_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug)]
pub struct UndoFileRecord {
    pub rel_path: String,
    pub existed_before: bool,
    pub old_bytes: Vec<u8>,
    pub old_mode: Option<u32>,
    pub post_hash: String,
}

#[derive(Clone, Debug)]
pub struct RestoredFile {
    pub path: String,
    pub removed: bool,
}

fn undo_dir(root: &Path) -> Result<PathBuf, String> {
    let home = std::env::var("HOME")
        .ok()
        .filter(|h| !h.trim().is_empty())
        .map(PathBuf::from)
        .ok_or_else(|| "HOME is not set; refusing to store undo records in a shared directory".to_string())?;
    let hash = sha::sha256_hex(root.to_string_lossy().as_bytes());
    Ok(home.join(".meridian").join("cache").join("agent-coder").join("edit-undo").join(&hash[..16]))
}

fn make_id() -> String {
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let pid = std::process::id();
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{ms:x}-{pid:x}-{seq:x}")
}

fn set_dir_private(dir: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0o700)).map_err(|e| format!("cannot set permissions on undo dir: {e}"))?;
    }
    #[cfg(not(unix))]
    let _ = dir;
    Ok(())
}

fn create_new_file(path: &Path, mode: u32) -> Result<fs::File, std::io::Error> {
    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(mode);
    }
    #[cfg(not(unix))]
    let _ = mode;
    opts.open(path)
}

/// Deletes an undo snapshot if it exists (used when an apply rolls back cleanly).
pub fn delete_snapshot(root: &Path, id: &str) {
    if let Ok(dir) = undo_dir(root) {
        let _ = fs::remove_file(dir.join(format!("{id}.json")));
    }
}

/// Saves an undo snapshot atomically and returns its ID.
pub fn save_snapshot(root: &Path, files: &[UndoFileRecord]) -> Result<String, String> {
    let dir = undo_dir(root)?;
    fs::create_dir_all(&dir).map_err(|e| format!("cannot create undo dir: {e}"))?;
    if let Some(parent) = dir.parent() {
        set_dir_private(parent)?;
    }
    set_dir_private(&dir)?;

    let id = make_id();
    let json_files: Vec<Value> = files
        .iter()
        .map(|f| {
            json!({
                "path": f.rel_path,
                "existed_before": f.existed_before,
                "old_bytes_b64": quick::b64::encode(&f.old_bytes),
                "old_mode": f.old_mode,
                "post_hash": f.post_hash,
            })
        })
        .collect();

    let payload = json!({
        "id": id,
        "root": root.to_string_lossy(),
        "files": json_files,
    });
    let bytes = serde_json::to_vec(&payload).map_err(|e| format!("cannot encode undo record: {e}"))?;

    let final_path = dir.join(format!("{id}.json"));
    let tmp_path = dir.join(format!(".{id}.tmp"));
    {
        let mut f = create_new_file(&tmp_path, 0o600).map_err(|e| format!("cannot create temp undo file: {e}"))?;
        f.write_all(&bytes).map_err(|e| format!("cannot write temp undo file: {e}"))?;
        let _ = f.sync_all();
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600));
    }
    fs::rename(&tmp_path, &final_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("cannot save undo record: {e}")
    })?;
    Ok(id)
}

struct VerifiedUndoItem {
    full: PathBuf,
    rec: UndoFileRecord,
    already_done: bool,
    cur_bytes: Vec<u8>,
    cur_mode: Option<u32>,
}

/// Verifies every file still matches the post-apply hash (or already restored state), then restores.
pub fn restore_snapshot(root: &Path, id: &str) -> Result<Vec<RestoredFile>, String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return Err("invalid undo id".to_string());
    }

    let path = undo_dir(root)?.join(format!("{id}.json"));
    if !path.is_file() {
        return Err(format!("undo record '{id}' not found"));
    }

    let raw = fs::read(&path).map_err(|e| format!("cannot read undo record '{id}': {e}"))?;
    let val: Value = serde_json::from_slice(&raw).map_err(|_| format!("undo record '{id}' is damaged"))?;

    let rec_root = val.get("root").and_then(|v| v.as_str()).ok_or_else(|| format!("undo record '{id}' is missing root"))?;
    if rec_root != root.to_string_lossy() {
        return Err(format!("refused: undo record '{id}' belongs to a different root"));
    }

    let arr = val.get("files").and_then(|v| v.as_array()).ok_or_else(|| format!("undo record '{id}' is damaged"))?;

    let mut items: Vec<VerifiedUndoItem> = Vec::with_capacity(arr.len());
    for item in arr {
        let rel = item.get("path").and_then(|v| v.as_str()).ok_or_else(|| "undo record missing file path".to_string())?;
        let existed_before = item.get("existed_before").and_then(|v| v.as_bool()).unwrap_or(true);
        let b64 = item.get("old_bytes_b64").and_then(|v| v.as_str()).ok_or_else(|| "undo record missing old_bytes_b64".to_string())?;
        let old_bytes = quick::b64::decode(b64).ok_or_else(|| "undo record has invalid base64".to_string())?;
        let old_mode = item.get("old_mode").and_then(|v| v.as_u64()).map(|m| m as u32);
        let post_hash = item.get("post_hash").and_then(|v| v.as_str()).ok_or_else(|| "undo record missing post_hash".to_string())?.to_string();

        let full = safe_inside(root, rel, !existed_before)?;
        let (already_done, cur_bytes, cur_mode) = if !existed_before && !full.exists() {
            (true, Vec::new(), None)
        } else {
            let cur = fs::read(&full).map_err(|e| format!("cannot read '{}' to verify undo: {e}", rel))?;
            let cur_hash = sha::sha256_hex(&cur);
            let mode = get_unix_mode(&full);
            if cur_hash == post_hash {
                (false, cur, mode)
            } else if existed_before && cur_hash == sha::sha256_hex(&old_bytes) {
                (true, cur, mode)
            } else {
                return Err(format!("refused: '{}' changed after apply, so undo cannot safely overwrite it", rel_slash(root, &full)));
            }
        };

        items.push(VerifiedUndoItem {
            full,
            rec: UndoFileRecord { rel_path: rel.to_string(), existed_before, old_bytes, old_mode, post_hash },
            already_done,
            cur_bytes,
            cur_mode,
        });
    }

    // Stage all temp files first, then rename atomically.
    let mut staged: Vec<(usize, PathBuf, PathBuf)> = Vec::new();
    let mut to_remove: Vec<(usize, PathBuf)> = Vec::new();
    let mut restored: Vec<RestoredFile> = Vec::new();
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);

    for (idx, item) in items.iter().enumerate() {
        if item.rec.existed_before {
            restored.push(RestoredFile { path: item.rec.rel_path.clone(), removed: false });
            if item.already_done {
                continue;
            }
            let parent = item.full.parent().ok_or_else(|| format!("missing parent directory for '{}'", item.rec.rel_path))?;
            let tmp = parent.join(format!(".meridian-undo-{}-{}-{}-{}.tmp", std::process::id(), id, seq, idx));
            if let Err(e) = write_temp_with_mode(&tmp, &item.rec.old_bytes, item.rec.old_mode) {
                for (_, t, _) in &staged {
                    let _ = fs::remove_file(t);
                }
                return Err(format!("cannot stage undo for '{}': {e}", item.rec.rel_path));
            }
            staged.push((idx, tmp, item.full.clone()));
        } else {
            restored.push(RestoredFile { path: item.rec.rel_path.clone(), removed: true });
            if !item.already_done {
                to_remove.push((idx, item.full.clone()));
            }
        }
    }

    let mut renamed: Vec<usize> = Vec::new();
    for (pos, (item_idx, tmp, dst)) in staged.iter().enumerate() {
        if let Err(e) = fs::rename(tmp, dst) {
            for (_, rem_tmp, _) in &staged[pos..] {
                let _ = fs::remove_file(rem_tmp);
            }
            let mut rb_errs: Vec<String> = Vec::new();
            for &done_idx in renamed.iter().rev() {
                let done = &items[done_idx];
                if let Some(parent) = done.full.parent() {
                    let rb_tmp = parent.join(format!(".meridian-undo-rb-{}-{}-{}-{}.tmp", std::process::id(), id, seq, done_idx));
                    match write_temp_with_mode(&rb_tmp, &done.cur_bytes, done.cur_mode)
                        .and_then(|()| fs::rename(&rb_tmp, &done.full).map_err(|re| re.to_string()))
                    {
                        Ok(()) => {}
                        Err(re) => {
                            let _ = fs::remove_file(&rb_tmp);
                            rb_errs.push(format!("'{}' stayed restored (rollback failed: {re})", done.rec.rel_path));
                        }
                    }
                }
            }
            if rb_errs.is_empty() {
                return Err(format!(
                    "cannot finalize undo rename for '{}': {e}; rolled back earlier file(s) and kept undo record '{id}'",
                    items[*item_idx].rec.rel_path
                ));
            }
            return Err(format!(
                "cannot finalize undo rename for '{}': {e}; partial undo kept record '{id}' (re-run undo to finish): {}",
                items[*item_idx].rec.rel_path,
                rb_errs.join("; ")
            ));
        }
        renamed.push(*item_idx);
    }

    let mut remove_errs: Vec<String> = Vec::new();
    for (item_idx, f) in &to_remove {
        if let Err(e) = fs::remove_file(f) {
            remove_errs.push(format!("'{}' ({e})", items[*item_idx].rec.rel_path));
        }
    }
    if !remove_errs.is_empty() {
        return Err(format!("undo could not remove new file(s): {}; undo record '{id}' kept so you can re-run undo", remove_errs.join(", ")));
    }

    // Remove used undo snapshot only after every restore and removal succeeded.
    let _ = fs::remove_file(&path);
    Ok(restored)
}

fn write_temp_with_mode(tmp: &Path, bytes: &[u8], mode: Option<u32>) -> Result<(), String> {
    {
        let mut f = create_new_file(tmp, mode.unwrap_or(0o600)).map_err(|e| e.to_string())?;
        f.write_all(bytes).map_err(|e| e.to_string())?;
        let _ = f.sync_all();
    }
    #[cfg(unix)]
    if let Some(m) = mode {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(tmp, fs::Permissions::from_mode(m)).map_err(|e| e.to_string())?;
    }
    #[cfg(not(unix))]
    let _ = mode;
    Ok(())
}

fn get_unix_mode(path: &Path) -> Option<u32> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::metadata(path).ok().map(|m| m.permissions().mode())
    }
    #[cfg(not(unix))]
    {
        let _ = path;
        None
    }
}
