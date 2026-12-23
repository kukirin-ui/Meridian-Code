//! Atomic undo snapshot storage and verified restore (pure std SHA-256 + base64).

use std::fs;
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

fn undo_dir(root: &Path) -> PathBuf {
    let home = std::env::var("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let hash = sha::sha256_hex(root.to_string_lossy().as_bytes());
    home.join(".meridian")
        .join("cache")
        .join("agent-coder")
        .join("edit-undo")
        .join(&hash[..16])
}

fn make_id() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let pid = std::process::id();
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{ms:x}-{pid:x}-{seq:x}")
}

/// Saves an undo snapshot atomically and returns its ID.
pub fn save_snapshot(root: &Path, files: &[UndoFileRecord]) -> Result<String, String> {
    let dir = undo_dir(root);
    fs::create_dir_all(&dir).map_err(|e| format!("cannot create undo dir: {e}"))?;

    let id = make_id();
    let json_files: Vec<Value> = files
        .iter()
        .map(|f| {
            json!({
                "path": f.rel_path,
                "existed_before": f.existed_before,
                "old_bytes_b64": base64_encode(&f.old_bytes),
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
        let mut f = fs::File::create(&tmp_path)
            .map_err(|e| format!("cannot create temp undo file: {e}"))?;
        f.write_all(&bytes)
            .map_err(|e| format!("cannot write temp undo file: {e}"))?;
        let _ = f.sync_all();
    }
    fs::rename(&tmp_path, &final_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("cannot save undo record: {e}")
    })?;
    Ok(id)
}

/// Verifies every file still matches the post-apply hash, then atomically restores old bytes.
pub fn restore_snapshot(root: &Path, id: &str) -> Result<Vec<RestoredFile>, String> {
    if id.is_empty()
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err("invalid undo id".to_string());
    }

    let path = undo_dir(root).join(format!("{id}.json"));
    if !path.is_file() {
        return Err(format!("undo record '{id}' not found"));
    }

    let raw = fs::read(&path).map_err(|e| format!("cannot read undo record '{id}': {e}"))?;
    let val: Value =
        serde_json::from_slice(&raw).map_err(|_| format!("undo record '{id}' is damaged"))?;

    let arr = val
        .get("files")
        .and_then(|v| v.as_array())
        .ok_or_else(|| format!("undo record '{id}' is damaged"))?;

    let mut records: Vec<(PathBuf, UndoFileRecord)> = Vec::with_capacity(arr.len());
    for item in arr {
        let rel = item
            .get("path")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "undo record missing file path".to_string())?;
        let existed_before = item
            .get("existed_before")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        let b64 = item
            .get("old_bytes_b64")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "undo record missing old_bytes_b64".to_string())?;
        let old_bytes = base64_decode(b64).ok_or_else(|| "undo record has invalid base64".to_string())?;
        let old_mode = item
            .get("old_mode")
            .and_then(|v| v.as_u64())
            .map(|m| m as u32);
        let post_hash = item
            .get("post_hash")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "undo record missing post_hash".to_string())?
            .to_string();

        let full = safe_inside(root, rel, false)?;
        let cur_bytes = fs::read(&full)
            .map_err(|e| format!("cannot read '{}' to verify undo: {e}", rel))?;
        let cur_hash = sha::sha256_hex(&cur_bytes);
        if cur_hash != post_hash {
            return Err(format!(
                "refused: '{}' changed after apply, so undo cannot safely overwrite it",
                rel_slash(root, &full)
            ));
        }

        records.push((
            full,
            UndoFileRecord {
                rel_path: rel.to_string(),
                existed_before,
                old_bytes,
                old_mode,
                post_hash,
            },
        ));
    }

    // Stage all temp files first, then rename atomically.
    let mut staged: Vec<(PathBuf, PathBuf)> = Vec::new();
    let mut to_remove: Vec<PathBuf> = Vec::new();
    let mut restored: Vec<RestoredFile> = Vec::new();

    for (idx, (full, rec)) in records.iter().enumerate() {
        if rec.existed_before {
            let parent = full
                .parent()
                .ok_or_else(|| format!("missing parent directory for '{}'", rec.rel_path))?;
            let tmp = parent.join(format!(
                ".meridian-undo-{}-{}-{}.tmp",
                std::process::id(),
                id,
                idx
            ));
            if let Err(e) = write_temp_with_mode(&tmp, &rec.old_bytes, rec.old_mode) {
                for (t, _) in &staged {
                    let _ = fs::remove_file(t);
                }
                return Err(format!("cannot stage undo for '{}': {e}", rec.rel_path));
            }
            staged.push((tmp, full.clone()));
            restored.push(RestoredFile {
                path: rec.rel_path.clone(),
                removed: false,
            });
        } else {
            to_remove.push(full.clone());
            restored.push(RestoredFile {
                path: rec.rel_path.clone(),
                removed: true,
            });
        }
    }

    for (tmp, dst) in &staged {
        if let Err(e) = fs::rename(tmp, dst) {
            let _ = fs::remove_file(tmp);
            return Err(format!("cannot finalize undo rename: {e}"));
        }
    }
    for f in &to_remove {
        let _ = fs::remove_file(f);
    }

    // Remove used undo snapshot so a second undo refuses cleanly.
    let _ = fs::remove_file(&path);
    Ok(restored)
}

fn write_temp_with_mode(tmp: &Path, bytes: &[u8], mode: Option<u32>) -> Result<(), String> {
    {
        let mut f = fs::File::create(tmp).map_err(|e| e.to_string())?;
        f.write_all(bytes).map_err(|e| e.to_string())?;
        let _ = f.sync_all();
    }
    #[cfg(unix)]
    if let Some(m) = mode {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(tmp, fs::Permissions::from_mode(m));
    }
    #[cfg(not(unix))]
    let _ = mode;
    Ok(())
}
const B64_TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i] as u32;
        let b1 = if i + 1 < input.len() { input[i + 1] as u32 } else { 0 };
        let b2 = if i + 2 < input.len() { input[i + 2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(B64_TABLE[((n >> 18) & 63) as usize] as char);
        out.push(B64_TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if i + 1 < input.len() {
            B64_TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if i + 2 < input.len() {
            B64_TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
        i += 3;
    }
    out
}

fn base64_decode(input: &str) -> Option<Vec<u8>> {
    let bytes = input.as_bytes();
    if bytes.len() % 4 != 0 {
        return None;
    }
    let val = |c: u8| -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for chunk in bytes.chunks_exact(4) {
        let v0 = val(chunk[0])?;
        let v1 = val(chunk[1])?;
        out.push(((v0 << 2) | (v1 >> 4)) as u8);
        if chunk[2] != b'=' {
            let v2 = val(chunk[2])?;
            out.push((((v1 & 0x0f) << 4) | (v2 >> 2)) as u8);
            if chunk[3] != b'=' {
                let v3 = val(chunk[3])?;
                out.push((((v2 & 0x03) << 6) | v3) as u8);
            }
        }
    }
    Some(out)
}
