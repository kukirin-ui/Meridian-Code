//! Path confinement, canonicalization, and directory skip rules.

use std::path::{Component, Path, PathBuf};

/// Folders skipped during traversal, matching `SKIP` in `meridian-coder.js`.
pub const SKIP_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "build",
    "dist",
    "__pycache__",
    ".gradle",
    ".idea",
    "venv",
    ".venv",
    "target",
    ".meridian-coder",
];

/// Returns true if a directory name should always be skipped.
pub fn is_skipped_dir(name: &str) -> bool {
    name.starts_with('.') || SKIP_DIRS.contains(&name)
}

/// Expands a leading `~` or `~/` using `HOME`.
pub fn expand_tilde(raw: &str) -> PathBuf {
    if raw == "~" {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home);
        }
    } else if let Some(rest) = raw.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(rest);
        }
    }
    PathBuf::from(raw)
}

/// Resolves and validates a project root directory.
pub fn canonical_root(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("root folder is required".to_string());
    }
    if trimmed.contains('\0') {
        return Err("invalid root path".to_string());
    }
    let expanded = expand_tilde(trimmed);
    let canon = std::fs::canonicalize(&expanded)
        .map_err(|_| format!("no such folder: {trimmed}"))?;
    if !canon.is_dir() {
        return Err(format!("not a folder: {trimmed}"));
    }
    if canon == Path::new("/") {
        return Err("refusing to scan filesystem root /".to_string());
    }
    Ok(canon)
}

/// Resolves a user-supplied path inside `root`, rejecting any escape (including via symlinks).
pub fn inside(root: &Path, raw: &str) -> Result<PathBuf, String> {
    let p = raw.trim();
    if p.contains('\0') {
        return Err("invalid path".to_string());
    }
    if p.is_empty() || p == "." {
        return Ok(root.to_path_buf());
    }
    let candidate = if Path::new(p).is_absolute() {
        PathBuf::from(p)
    } else {
        root.join(p)
    };
    let full = match std::fs::canonicalize(&candidate) {
        Ok(c) => c,
        Err(_) => {
            // If target does not exist, still reject lexical traversal outside root.
            let norm = normalize_lexical(&candidate);
            if !norm.starts_with(root) {
                return Err(format!("outside the project folder: {p}"));
            }
            return Err(format!("no such path: {p}"));
        }
    };
    if !full.starts_with(root) {
        return Err(format!("outside the project folder: {p}"));
    }
    Ok(full)
}

/// Checks that a discovered filesystem entry (which may be a symlink) stays inside `root`.
/// Returns its canonical path if safe, or `None` if it escapes `root` or is broken.
pub fn resolve_inside(root: &Path, path: &Path) -> Option<PathBuf> {
    let canon = std::fs::canonicalize(path).ok()?;
    if canon.starts_with(root) {
        Some(canon)
    } else {
        None
    }
}

/// Converts a path inside `root` to a forward-slash relative path string.
pub fn rel_slash(root: &Path, full: &Path) -> Option<String> {
    let rel = full.strip_prefix(root).ok()?;
    let mut parts = Vec::new();
    for comp in rel.components() {
        if let Component::Normal(s) = comp {
            parts.push(s.to_string_lossy().into_owned());
        }
    }
    Some(parts.join("/"))
}

/// Returns true if a relative path looks like a test file.
pub fn is_test_path(rel: &str) -> bool {
    let lower = rel.to_ascii_lowercase();
    if lower.starts_with("test/")
        || lower.starts_with("tests/")
        || lower.contains("/test/")
        || lower.contains("/tests/")
        || lower.contains("/__tests__/")
        || lower.contains("/spec/")
        || lower.contains("/specs/")
    {
        return true;
    }
    let name = lower.rsplit('/').next().unwrap_or(&lower);
    name.starts_with("test_")
        || name.ends_with("_test.py")
        || name.ends_with("_test.go")
        || name.ends_with("_test.rs")
        || name.ends_with("_test.rb")
        || name.ends_with("_spec.rb")
        || name.contains(".test.")
        || name.contains(".spec.")
        || name.ends_with("test.java")
        || name.ends_with("tests.java")
        || name.ends_with("test.kt")
        || name.ends_with("tests.kt")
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
            Component::Normal(c) => out.push(c),
        }
    }
    out
}

/// Returns true if a relative path looks like a test, mock, stub, or fixture file.
pub fn is_test_or_mock_path(rel: &str) -> bool {
    if is_test_path(rel) {
        return true;
    }
    let lower = rel.to_ascii_lowercase();
    if lower.starts_with("mock/")
        || lower.starts_with("mocks/")
        || lower.contains("/mock/")
        || lower.contains("/mocks/")
        || lower.contains("/__mocks__/")
        || lower.contains("/fixture/")
        || lower.contains("/fixtures/")
        || lower.contains("/stub/")
        || lower.contains("/stubs/")
    {
        return true;
    }
    let name = lower.rsplit('/').next().unwrap_or(&lower);
    name.starts_with("mock_")
        || name.ends_with("_mock.py")
        || name.ends_with("_mock.go")
        || name.ends_with("_mock.rs")
        || name.contains(".mock.")
        || name.ends_with("mock.java")
        || name.ends_with("mock.kt")
}

/// Returns the parent folder of a slash-separated relative path (empty string for root).
pub fn folder_of(rel: &str) -> &str {
    rel.rsplit_once('/').map(|(d, _)| d).unwrap_or("")
}
