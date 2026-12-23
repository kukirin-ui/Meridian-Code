//! Unified diff parser (`--- a/...`, `+++ b/...`, `@@ ... @@` hunks).

#[derive(Clone, Debug)]
pub struct PatchEdit {
    pub path: String,
    pub search: String,
    pub replace: String,
    pub is_new_file: bool,
}

/// Parses a standard unified diff string into a list of edits.
pub fn parse_unified_diff(patch: &str) -> Result<Vec<PatchEdit>, String> {
    let lines: Vec<&str> = patch
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l))
        .collect();

    let mut edits: Vec<PatchEdit> = Vec::new();
    let mut i = 0usize;
    let mut current_old: Option<String> = None;
    let mut current_new: Option<String> = None;

    while i < lines.len() {
        let line = lines[i];

        if line.starts_with("diff --git ") {
            current_old = None;
            current_new = None;
            i += 1;
            continue;
        }
        if let Some(rest) = line.strip_prefix("--- ") {
            current_old = Some(clean_diff_path(rest));
            i += 1;
            continue;
        }
        if let Some(rest) = line.strip_prefix("+++ ") {
            current_new = Some(clean_diff_path(rest));
            i += 1;
            continue;
        }
        if line.starts_with("@@ ") {
            let Some(new_path) = current_new.clone() else {
                return Err("unified diff hunk appeared before +++ file header".to_string());
            };
            let is_new_file = current_old.as_deref() == Some("/dev/null");
            if new_path == "/dev/null" {
                return Err("file deletion via /dev/null is not supported by apply".to_string());
            }

            i += 1;
            let mut search_lines: Vec<String> = Vec::new();
            let mut replace_lines: Vec<String> = Vec::new();
            let mut saw_hunk_line = false;

            while i < lines.len() {
                let hl = lines[i];
                if hl.starts_with("@@ ")
                    || hl.starts_with("diff --git ")
                    || hl.starts_with("--- ")
                    || hl.starts_with("+++ ")
                {
                    break;
                }
                if hl.starts_with("\\ No newline at end of file") {
                    i += 1;
                    continue;
                }
                if let Some(rest) = hl.strip_prefix(' ') {
                    search_lines.push(rest.to_string());
                    replace_lines.push(rest.to_string());
                    saw_hunk_line = true;
                } else if let Some(rest) = hl.strip_prefix('-') {
                    search_lines.push(rest.to_string());
                    saw_hunk_line = true;
                } else if let Some(rest) = hl.strip_prefix('+') {
                    replace_lines.push(rest.to_string());
                    saw_hunk_line = true;
                } else if hl.is_empty() && i + 1 == lines.len() {
                    // Trailing newline at end of patch string.
                    i += 1;
                    break;
                } else if hl.is_empty() {
                    // Treat bare empty line inside a hunk as blank context line.
                    search_lines.push(String::new());
                    replace_lines.push(String::new());
                    saw_hunk_line = true;
                } else {
                    return Err(format!(
                        "unexpected line in unified diff hunk at line {}: '{}'",
                        i + 1,
                        hl.chars().take(60).collect::<String>()
                    ));
                }
                i += 1;
            }

            if !saw_hunk_line {
                return Err(format!("empty hunk in unified diff for '{new_path}'"));
            }

            edits.push(PatchEdit {
                path: new_path,
                search: search_lines.join("\n"),
                replace: replace_lines.join("\n"),
                is_new_file,
            });
            continue;
        }

        i += 1;
    }

    if edits.is_empty() {
        return Err("unified diff contains no hunks".to_string());
    }
    Ok(edits)
}

fn clean_diff_path(raw: &str) -> String {
    // Strip optional timestamp after tab.
    let path_part = raw.split('\t').next().unwrap_or(raw).trim();
    let unquoted = path_part
        .strip_prefix('"')
        .and_then(|s| s.strip_suffix('"'))
        .unwrap_or(path_part);
    if unquoted == "/dev/null" {
        return "/dev/null".to_string();
    }
    if let Some(rest) = unquoted.strip_prefix("a/") {
        return rest.to_string();
    }
    if let Some(rest) = unquoted.strip_prefix("b/") {
        return rest.to_string();
    }
    unquoted.to_string()
}
