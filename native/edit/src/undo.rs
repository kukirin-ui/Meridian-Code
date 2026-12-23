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
    let hash = sha256_hex(root.to_string_lossy().as_bytes());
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
        let cur_hash = sha256_hex(&cur_bytes);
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

/// Pure-std SHA-256 hex digest.
pub fn sha256_hex(data: &[u8]) -> String {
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

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 64];
    for chunk in padded.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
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
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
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
