//! Safe root-confined path resolution, symlink checks, .git guard, and size limit.

use std::fs;
use std::path::{Component, Path, PathBuf};

/// Maximum file size allowed for reading or writing (4 MB).
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;

/// Expands a leading `~` using `HOME`.
pub fn expand_tilde(raw: &str) -> PathBuf {
    if raw == "~" {
        if let Ok(h) = std::env::var("HOME") {
            return PathBuf::from(h);
        }
    } else if let Some(rest) = raw.strip_prefix("~/") {
        if let Ok(h) = std::env::var("HOME") {
            return PathBuf::from(h).join(rest);
        }
    }
    PathBuf::from(raw)
}

/// Resolves and canonicalizes a project root directory.
pub fn canonical_root(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("missing root path".to_string());
    }
    let expanded = expand_tilde(trimmed);
    let canon = fs::canonicalize(&expanded)
        .map_err(|e| format!("cannot resolve root '{}': {e}", trimmed))?;
    if !canon.is_dir() {
        return Err(format!("root is not a directory: {}", trimmed));
    }
    Ok(canon)
}

/// Returns true if any component of the path is `.git` (case-insensitive).
pub fn has_git_component(path: &Path) -> bool {
    path.components().any(|c| match c {
        Component::Normal(name) => name
            .to_str()
            .is_some_and(|s| s.eq_ignore_ascii_case(".git")),
        _ => false,
    })
}

/// Resolves `raw` strictly inside `root`, following symlinks and rejecting `.git`.
/// When `allow_missing` is true, missing leaf files are permitted if their nearest existing
/// ancestor resolves inside `root` and no remaining component escapes or touches `.git`.
pub fn safe_inside(root: &Path, raw: &str, allow_missing: bool) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("missing file path".to_string());
    }
    let rel_or_abs = expand_tilde(trimmed);
    if has_git_component(&rel_or_abs) {
        return Err(format!("refused: .git paths are not allowed ({trimmed})"));
    }

    let joined = if rel_or_abs.is_absolute() {
        rel_or_abs
    } else {
        root.join(&rel_or_abs)
    };

    if joined.exists() || joined.symlink_metadata().is_ok() {
        let canon = fs::canonicalize(&joined)
            .map_err(|e| format!("cannot resolve path '{trimmed}': {e}"))?;
        if !canon.starts_with(root) {
            return Err(format!("refused: path escapes root ({trimmed})"));
        }
        if has_git_component(&canon) {
            return Err(format!("refused: .git paths are not allowed ({trimmed})"));
        }
        return Ok(canon);
    }

    if !allow_missing {
        return Err(format!("file does not exist: {trimmed}"));
    }

    // Walk up to the nearest existing ancestor, canonicalize it, and re-attach remaining normal parts.
    let mut missing_parts: Vec<std::ffi::OsString> = Vec::new();
    let mut cur = joined.as_path();
    loop {
        if cur.exists() {
            let canon_ancestor = fs::canonicalize(cur)
                .map_err(|e| format!("cannot resolve parent for '{trimmed}': {e}"))?;
            if !canon_ancestor.starts_with(root) {
                return Err(format!("refused: path escapes root ({trimmed})"));
            }
            let mut out = canon_ancestor;
            for part in missing_parts.into_iter().rev() {
                if part
                    .to_str()
                    .is_some_and(|s| s.eq_ignore_ascii_case(".git"))
                {
                    return Err(format!("refused: .git paths are not allowed ({trimmed})"));
                }
                out.push(part);
            }
            if has_git_component(&out) {
                return Err(format!("refused: .git paths are not allowed ({trimmed})"));
            }
            return Ok(out);
        }
        let Some(name) = cur.file_name() else {
            return Err(format!("refused: path escapes root ({trimmed})"));
        };
        if name == ".." || name == "." {
            // Normalize lexical components before walking up.
            let norm = normalize_lexical(&joined);
            if !norm.starts_with(root) {
                return Err(format!("refused: path escapes root ({trimmed})"));
            }
            return safe_inside_normalized(root, &norm, trimmed);
        }
        missing_parts.push(name.to_os_string());
        let Some(parent) = cur.parent() else {
            return Err(format!("refused: path escapes root ({trimmed})"));
        };
        cur = parent;
    }
}

fn safe_inside_normalized(root: &Path, norm: &Path, raw: &str) -> Result<PathBuf, String> {
    if has_git_component(norm) {
        return Err(format!("refused: .git paths are not allowed ({raw})"));
    }
    let mut missing_parts: Vec<std::ffi::OsString> = Vec::new();
    let mut cur = norm;
    while !cur.exists() {
        let Some(name) = cur.file_name() else {
            return Err(format!("refused: path escapes root ({raw})"));
        };
        missing_parts.push(name.to_os_string());
        let Some(parent) = cur.parent() else {
            return Err(format!("refused: path escapes root ({raw})"));
        };
        cur = parent;
    }
    let canon = fs::canonicalize(cur)
        .map_err(|e| format!("cannot resolve parent for '{raw}': {e}"))?;
    if !canon.starts_with(root) {
        return Err(format!("refused: path escapes root ({raw})"));
    }
    let mut out = canon;
    for part in missing_parts.into_iter().rev() {
        out.push(part);
    }
    if has_git_component(&out) {
        return Err(format!("refused: .git paths are not allowed ({raw})"));
    }
    Ok(out)
}

fn normalize_lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(p) => out.push(p.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            Component::Normal(s) => out.push(s),
        }
    }
    out
}

/// Formats a path relative to `root` with forward slashes.
pub fn rel_slash(root: &Path, full: &Path) -> String {
    match full.strip_prefix(root) {
        Ok(rel) => rel
            .components()
            .filter_map(|c| match c {
                Component::Normal(s) => Some(s.to_string_lossy().into_owned()),
                _ => None,
            })
            .collect::<Vec<_>>()
            .join("/"),
        Err(_) => full.to_string_lossy().into_owned(),
    }
}

/// Reads a UTF-8 file after checking that it is a regular file and at most 4 MB.
pub fn read_checked_text(full: &Path, rel: &str) -> Result<(String, Vec<u8>), String> {
    let meta = fs::metadata(full).map_err(|e| format!("cannot stat '{rel}': {e}"))?;
    if !meta.is_file() {
        return Err(format!("path is not a regular file: {rel}"));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(format!(
            "refused: '{rel}' is {} bytes, over the 4 MB limit",
            meta.len()
        ));
    }
    let bytes = fs::read(full).map_err(|e| format!("cannot read '{rel}': {e}"))?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(format!(
            "refused: '{rel}' is {} bytes, over the 4 MB limit",
            bytes.len()
        ));
    }
    let text = String::from_utf8(bytes.clone())
        .map_err(|_| format!("refused: '{rel}' is not valid UTF-8 text"))?;
    Ok((text, bytes))
}
