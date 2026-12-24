//! Unified diff parser (`--- a/...`, `+++ b/...`, `@@ ... @@` hunks).

#[derive(Clone, Debug)]
pub struct PatchEdit {
    pub path: String,
    pub search: String,
    pub replace: String,
    pub is_new_file: bool,
    pub old_no_newline: bool,
    pub new_no_newline: bool,
}

/// Parses a standard unified diff string into a list of edits.
pub fn parse_unified_diff(patch: &str) -> Result<Vec<PatchEdit>, String> {
    let lines: Vec<&str> = patch.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).collect();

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
            current_old = Some(said_path(rest));
            i += 1;
            continue;
        }
        if let Some(rest) = line.strip_prefix("+++ ") {
            current_new = Some(said_path(rest));
            i += 1;
            continue;
        }
        if line.starts_with("@@ ") {
            let Some(new_path) = current_new.as_deref().map(|n| without_prefix(current_old.as_deref(), n)) else {
                return Err("unified diff hunk appeared before +++ file header".to_string());
            };
            let is_new_file = current_old.as_deref() == Some("/dev/null");
            if new_path == "/dev/null" {
                return Err("file deletion via /dev/null is not supported by apply".to_string());
            }

            let counts = parse_hunk_counts(line);
            i += 1;
            let mut search_lines: Vec<String> = Vec::new();
            let mut replace_lines: Vec<String> = Vec::new();
            let mut saw_hunk_line = false;
            let mut seen_old = 0usize;
            let mut seen_new = 0usize;
            let mut last_kind: Option<u8> = None;
            let mut old_no_newline = false;
            let mut new_no_newline = false;

            while i < lines.len() {
                let hl = lines[i];
                if hl.starts_with("@@ ") || hl.starts_with("diff --git ") || next_file(&lines, i, counts, (seen_old, seen_new)) {
                    break;
                }
                if hl.starts_with("\\ No newline at end of file") {
                    match last_kind {
                        Some(b'-') => old_no_newline = true,
                        Some(b'+') => new_no_newline = true,
                        Some(b' ') => {
                            old_no_newline = true;
                            new_no_newline = true;
                        }
                        _ => {}
                    }
                    i += 1;
                    continue;
                }

                let in_declared = counts.is_some_and(|(oc, nc)| seen_old < oc || seen_new < nc);
                if !in_declared && (hl.starts_with("--- ") || hl.starts_with("+++ ")) {
                    return Err(format!(
                        "ambiguous header-like line in unified diff hunk for '{}' at line {}: '{}'",
                        new_path,
                        i + 1,
                        hl.chars().take(60).collect::<String>()
                    ));
                }

                if let Some(rest) = hl.strip_prefix(' ') {
                    search_lines.push(rest.to_string());
                    replace_lines.push(rest.to_string());
                    seen_old += 1;
                    seen_new += 1;
                    last_kind = Some(b' ');
                    saw_hunk_line = true;
                } else if let Some(rest) = hl.strip_prefix('-') {
                    search_lines.push(rest.to_string());
                    seen_old += 1;
                    last_kind = Some(b'-');
                    saw_hunk_line = true;
                } else if let Some(rest) = hl.strip_prefix('+') {
                    replace_lines.push(rest.to_string());
                    seen_new += 1;
                    last_kind = Some(b'+');
                    saw_hunk_line = true;
                } else if hl.is_empty() && i + 1 == lines.len() {
                    // Trailing newline at end of patch string.
                    i += 1;
                    break;
                } else if hl.is_empty() {
                    // Treat bare empty line inside a hunk as blank context line.
                    search_lines.push(String::new());
                    replace_lines.push(String::new());
                    seen_old += 1;
                    seen_new += 1;
                    last_kind = Some(b' ');
                    saw_hunk_line = true;
                } else {
                    return Err(format!("unexpected line in unified diff hunk at line {}: '{}'", i + 1, hl.chars().take(60).collect::<String>()));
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
                old_no_newline,
                new_no_newline,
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

fn parse_hunk_counts(header: &str) -> Option<(usize, usize)> {
    let rest = header.strip_prefix("@@ ")?;
    let end = rest.find(" @@")?;
    let range = &rest[..end];
    let mut parts = range.split_whitespace();
    let old_part = parts.next()?.strip_prefix('-')?;
    let new_part = parts.next()?.strip_prefix('+')?;
    if parts.next().is_some() {
        return None;
    }
    let old_count = parse_range_count(old_part)?;
    let new_count = parse_range_count(new_part)?;
    Some((old_count, new_count))
}

fn parse_range_count(part: &str) -> Option<usize> {
    if let Some((start, count)) = part.split_once(',') {
        let _: usize = start.parse().ok()?;
        count.parse().ok()
    } else {
        let _: usize = part.parse().ok()?;
        Some(1)
    }
}

/// The three lines of a next file. `--- x` and `+++ y` that fill this hunk's counts exactly are its own last change, unless they
/// carry the names diff gives to files.
fn next_file(lines: &[&str], at: usize, counts: Option<(usize, usize)>, seen: (usize, usize)) -> bool {
    let [old, new, hunk] = match lines.get(at..at + 3) {
        Some(l) => [l[0], l[1], l[2]],
        None => return false,
    };
    if !(old.starts_with("--- ") && new.starts_with("+++ ") && hunk.starts_with("@@ ")) {
        return false;
    }
    let named = |l: &str, side: &str| said_path(&l[4..]).starts_with(side) || said_path(&l[4..]) == "/dev/null";
    counts != Some((seen.0 + 1, seen.1 + 1)) || (named(old, "a/") && named(new, "b/"))
}

/// A path as a header says it: without the time after a tab, and out of git's quotes.
fn said_path(raw: &str) -> String {
    let path = raw.split('\t').next().unwrap_or(raw).trim();
    match path.strip_prefix('"').and_then(|s| s.strip_suffix('"')) {
        Some(quoted) => unquote(quoted),
        None => path.to_string(),
    }
}

/// git writes a letter outside ASCII as its bytes in octal, and `"` and `\` with a `\` in front
fn unquote(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] != b'\\' || i + 1 == b.len() {
            out.push(b[i]);
            i += 1;
            continue;
        }
        let octal = b.get(i + 1..i + 4).filter(|d| d[0] <= b'3' && d.iter().all(|c| (b'0'..=b'7').contains(c)));
        if let Some(d) = octal {
            out.push(((d[0] - b'0') << 6) | ((d[1] - b'0') << 3) | (d[2] - b'0'));
            i += 4;
            continue;
        }
        out.push(match b[i + 1] {
            b'n' => b'\n',
            b't' => b'\t',
            b'r' => b'\r',
            c => c,
        });
        i += 2;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// diff puts `a/` before the old name and `b/` before the new one. The same name on both sides has no such prefix: there it is a folder.
fn without_prefix(old: Option<&str>, new: &str) -> String {
    if old == Some(new) {
        return new.to_string();
    }
    new.strip_prefix("b/").or_else(|| new.strip_prefix("a/")).unwrap_or(new).to_string()
}
