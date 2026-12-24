//! Operation dispatch for `apply`, `check`, and `undo`.

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::{json, Value};

use crate::check::check_source;
use crate::diff::unified_diff;
use crate::matcher::{apply_single_edit, Nearest};
use crate::patch::parse_unified_diff;
use crate::path::{canonical_root, read_checked_text, rel_slash, safe_inside, MAX_FILE_BYTES};
use crate::undo::{delete_snapshot, restore_snapshot, save_snapshot, UndoFileRecord};
use sha::sha256_hex;

static STAGE_SEQ: AtomicU64 = AtomicU64::new(1);

/// Dispatches an operation by name.
pub fn dispatch(op: &str, args: &Value) -> Result<Value, String> {
    match op {
        "apply" => op_apply(args),
        "check" => op_check(args),
        "undo" => op_undo(args),
        _ => Err(format!("unknown op '{op}'; expected one of: apply, check, undo")),
    }
}

struct EditSpec {
    path: String,
    search: String,
    replace: String,
    is_new_file: bool,
    old_no_newline: bool,
    new_no_newline: bool,
}

struct FileState {
    full: PathBuf,
    rel: String,
    existed_before: bool,
    old_bytes: Vec<u8>,
    old_mode: Option<u32>,
    old_whole: bool,
    orig_text: String,
    cur_text: String,
    edits_applied: Vec<AppliedRecord>,
}

struct AppliedRecord {
    how: &'static str,
    similarity: f64,
    start_line: usize,
    end_line: usize,
    notes: Vec<String>,
}

fn op_apply(args: &Value) -> Result<Value, String> {
    let root_raw = args.get("root").and_then(|v| v.as_str()).ok_or_else(|| "missing required field 'root'".to_string())?;
    let root = canonical_root(root_raw)?;
    let dry = args.get("dry").and_then(|v| v.as_bool()).unwrap_or(false);

    let specs = parse_edit_specs(args)?;
    if specs.is_empty() {
        return Err("no edits provided".to_string());
    }

    // Track per-file state in deterministic order of first appearance.
    let mut order: Vec<PathBuf> = Vec::new();
    let mut states: HashMap<PathBuf, FileState> = HashMap::new();

    for spec in &specs {
        let full = safe_inside(&root, &spec.path, spec.is_new_file)?;
        let rel = rel_slash(&root, &full);

        if !states.contains_key(&full) {
            let (existed_before, old_bytes, old_mode, orig_text) = if full.exists() {
                let (text, bytes) = read_checked_text(&full, &rel)?;
                let mode = get_unix_mode(&full);
                (true, bytes, mode, text)
            } else if spec.is_new_file {
                (false, Vec::new(), None, String::new())
            } else {
                return Err(format!("file does not exist: {rel}"));
            };

            let old_check = check_source(&full, &orig_text);
            order.push(full.clone());
            states.insert(
                full.clone(),
                FileState {
                    full: full.clone(),
                    rel,
                    existed_before,
                    old_bytes,
                    old_mode,
                    old_whole: old_check.whole,
                    orig_text: orig_text.clone(),
                    cur_text: orig_text,
                    edits_applied: Vec::new(),
                },
            );
        }

        let st = states.get_mut(&full).unwrap();
        if spec.is_new_file && !st.existed_before && st.cur_text.is_empty() && spec.search.is_empty() {
            let lines = spec.replace.lines().count().max(1);
            let new_text = if spec.new_no_newline {
                spec.replace.clone()
            } else if spec.replace.is_empty() {
                String::new()
            } else {
                format!("{}\n", spec.replace)
            };
            if new_text.len() as u64 > MAX_FILE_BYTES {
                return Err(format!("refused: new file '{}' would exceed the 4 MB limit", st.rel));
            }
            st.cur_text = new_text;
            st.edits_applied.push(AppliedRecord { how: "new_file", similarity: 1.0, start_line: 1, end_line: lines, notes: Vec::new() });
            continue;
        }

        let prev_line_count = count_logical_lines(&st.cur_text);
        match apply_single_edit(&st.rel, &st.cur_text, &spec.search, &spec.replace) {
            Ok(matched) => {
                let mut new_text = matched.new_text;
                if spec.old_no_newline != spec.new_no_newline && matched.end_line >= prev_line_count {
                    if spec.new_no_newline {
                        if let Some(stripped) = new_text.strip_suffix("\r\n") {
                            new_text = stripped.to_string();
                        } else if let Some(stripped) = new_text.strip_suffix('\n') {
                            new_text = stripped.to_string();
                        }
                    } else if spec.old_no_newline && !new_text.ends_with('\n') {
                        let eol = if st.cur_text.contains("\r\n") { "\r\n" } else { "\n" };
                        new_text.push_str(eol);
                    }
                }
                if new_text.len() as u64 > MAX_FILE_BYTES {
                    return Err(format!("refused: edited '{}' would exceed the 4 MB limit", st.rel));
                }
                st.cur_text = new_text;
                st.edits_applied.push(AppliedRecord {
                    how: matched.how,
                    similarity: matched.similarity,
                    start_line: matched.start_line,
                    end_line: matched.end_line,
                    notes: matched.notes,
                });
            }
            Err(fail) => {
                return Ok(refusal_json(&fail.why, &fail.nearest));
            }
        }
    }

    // Run post-edit lexer check on every touched file; `check: false` leaves that to an asker with the language's own tool.
    let judge = args.get("check").and_then(Value::as_bool) != Some(false);
    for full in &order {
        let st = &states[full];
        let post_check = check_source(&st.full, &st.cur_text);
        if judge && st.old_whole && !post_check.whole {
            let why = if let Some(first) = post_check.issues.first() {
                format!("refused: edit breaks '{}' at line {} col {} ({})", st.rel, first.line, first.col, first.why)
            } else {
                format!("refused: edit breaks '{}'", st.rel)
            };
            return Ok(refusal_json(&why, &[]));
        }
    }

    // Build response entries.
    let mut file_results: Vec<Value> = Vec::with_capacity(order.len());
    for full in &order {
        let st = &states[full];
        let diff = unified_diff(&st.rel, &st.orig_text, &st.cur_text);
        // Summarize first/aggregate edit metadata for the file.
        let first = &st.edits_applied[0];
        let min_sim = st.edits_applied.iter().map(|e| e.similarity).fold(1.0f64, f64::min);
        let start_line = st.edits_applied.iter().map(|e| e.start_line).min().unwrap_or(first.start_line);
        let end_line = st.edits_applied.iter().map(|e| e.end_line).max().unwrap_or(first.end_line);

        let notes: Vec<&str> = st.edits_applied.iter().flat_map(|e| e.notes.iter().map(String::as_str)).collect();
        let mut entry = json!({
            "path": st.rel,
            "how": first.how,
            "similarity": min_sim,
            "start_line": start_line,
            "end_line": end_line,
            "diff": diff,
        });
        if !notes.is_empty() {
            entry["notes"] = json!(notes);
        }
        file_results.push(entry);
    }

    if dry {
        return Ok(json!({
            "ok": true,
            "dry": true,
            "id": Value::Null,
            "files": file_results,
        }));
    }

    // Only write and snapshot files whose bytes actually changed.
    let changed_order: Vec<PathBuf> = order
        .iter()
        .filter(|full| {
            let st = &states[*full];
            !st.existed_before || st.cur_text.as_bytes() != st.old_bytes.as_slice()
        })
        .cloned()
        .collect();

    if changed_order.is_empty() {
        return Ok(json!({
            "ok": true,
            "id": Value::Null,
            "files": file_results,
        }));
    }

    // Save undo record before modifying any file on disk.
    let undo_records: Vec<UndoFileRecord> = changed_order
        .iter()
        .map(|full| {
            let st = &states[full];
            UndoFileRecord {
                rel_path: st.rel.clone(),
                existed_before: st.existed_before,
                old_bytes: st.old_bytes.clone(),
                old_mode: st.old_mode,
                post_hash: sha256_hex(st.cur_text.as_bytes()),
            }
        })
        .collect();
    let undo_id = save_snapshot(&root, &undo_records)?;

    let changed_states: Vec<&FileState> = changed_order.iter().map(|full| &states[full]).collect();
    commit_staged_with(&root, &undo_id, &changed_states, |a, b| fs::rename(a, b))?;

    Ok(json!({
        "ok": true,
        "id": undo_id,
        "files": file_results,
    }))
}

fn parse_edit_specs(args: &Value) -> Result<Vec<EditSpec>, String> {
    let has_edits = args.get("edits").is_some_and(|v| !v.is_null());
    let has_patch = args.get("patch").is_some_and(|v| !v.is_null());

    if has_edits && has_patch {
        return Err("provide either 'edits' or 'patch', not both".to_string());
    }
    if has_patch {
        let patch_str = args.get("patch").and_then(|v| v.as_str()).ok_or_else(|| "'patch' must be a string".to_string())?;
        let parsed = parse_unified_diff(patch_str)?;
        return Ok(parsed
            .into_iter()
            .map(|p| EditSpec {
                path: p.path,
                search: p.search,
                replace: p.replace,
                is_new_file: p.is_new_file,
                old_no_newline: p.old_no_newline,
                new_no_newline: p.new_no_newline,
            })
            .collect());
    }
    if has_edits {
        let arr = args.get("edits").and_then(|v| v.as_array()).ok_or_else(|| "'edits' must be an array".to_string())?;
        let mut out = Vec::with_capacity(arr.len());
        for (idx, item) in arr.iter().enumerate() {
            let path = item.get("path").and_then(|v| v.as_str()).ok_or_else(|| format!("edit[{idx}] is missing string 'path'"))?.to_string();
            let search = item.get("search").and_then(|v| v.as_str()).ok_or_else(|| format!("edit[{idx}] is missing string 'search'"))?.to_string();
            let replace = item.get("replace").and_then(|v| v.as_str()).ok_or_else(|| format!("edit[{idx}] is missing string 'replace'"))?.to_string();
            out.push(EditSpec { path, search, replace, is_new_file: false, old_no_newline: false, new_no_newline: false });
        }
        return Ok(out);
    }
    Err("missing 'edits' or 'patch' field".to_string())
}

fn refusal_json(why: &str, nearest: &[Nearest]) -> Value {
    let near_json: Vec<Value> = nearest
        .iter()
        .take(3)
        .map(|n| {
            json!({
                "path": n.path,
                "start_line": n.start_line,
                "end_line": n.end_line,
                "similarity": n.similarity,
                "text": n.text,
            })
        })
        .collect();
    json!({
        "ok": false,
        "why": why,
        "nearest": near_json,
    })
}

fn count_logical_lines(text: &str) -> usize {
    if text.is_empty() {
        return 0;
    }
    let trimmed = text.strip_suffix('\n').unwrap_or(text);
    trimmed.split('\n').count()
}

fn commit_staged_with<F>(root: &Path, undo_id: &str, states: &[&FileState], mut rename_fn: F) -> Result<(), String>
where
    F: FnMut(&Path, &Path) -> std::io::Result<()>,
{
    let seq = STAGE_SEQ.fetch_add(1, Ordering::Relaxed);
    let mut staged: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(states.len());
    for (idx, st) in states.iter().enumerate() {
        let parent = st.full.parent().ok_or_else(|| format!("missing parent directory for '{}'", st.rel))?;
        if !parent.exists() {
            if let Err(e) = fs::create_dir_all(parent) {
                cleanup_staged(&staged);
                delete_snapshot(root, undo_id);
                return Err(format!("cannot create directory for '{}': {e}", st.rel));
            }
        }
        let tmp = parent.join(format!(".meridian-edit-{}-{}-{}-{}.tmp", std::process::id(), undo_id, seq, idx));
        if let Err(e) = write_staged_file(&tmp, st.cur_text.as_bytes(), st.old_mode) {
            cleanup_staged(&staged);
            delete_snapshot(root, undo_id);
            return Err(format!("cannot write temp file for '{}': {e}", st.rel));
        }
        staged.push((tmp, st.full.clone()));
    }

    let mut applied: Vec<usize> = Vec::with_capacity(staged.len());
    for (idx, (tmp, dst)) in staged.iter().enumerate() {
        if let Err(e) = rename_fn(tmp, dst) {
            // Remove all remaining un-renamed temp files.
            cleanup_staged(&staged[idx..]);

            // Roll back every file already renamed in this batch.
            let mut rollback_results: Vec<(usize, Result<(), String>)> = Vec::new();
            for &done_idx in applied.iter().rev() {
                let done = states[done_idx];
                let rb = if done.existed_before {
                    match done.full.parent() {
                        Some(parent) => {
                            let rb_tmp = parent.join(format!(".meridian-edit-rb-{}-{}-{}-{}.tmp", std::process::id(), undo_id, seq, done_idx));
                            write_staged_file(&rb_tmp, &done.old_bytes, done.old_mode)
                                .and_then(|()| fs::rename(&rb_tmp, &done.full).map_err(|re| re.to_string()))
                                .inspect_err(|_| {
                                    let _ = fs::remove_file(&rb_tmp);
                                })
                        }
                        None => Err("missing parent directory".to_string()),
                    }
                } else {
                    fs::remove_file(&done.full).map_err(|re| re.to_string())
                };
                rollback_results.push((done_idx, rb));
            }

            let all_rolled_back = rollback_results.iter().all(|(_, r)| r.is_ok());
            if all_rolled_back {
                delete_snapshot(root, undo_id);
                return Err(format!("cannot rename '{}' into place: {e}; rolled back all {} earlier file(s)", states[idx].rel, applied.len()));
            }

            // Report the exact state of every file in the batch when rollback also failed.
            let mut details: Vec<String> = Vec::with_capacity(states.len());
            for (i, st) in states.iter().enumerate() {
                if let Some((_, rb)) = rollback_results.iter().find(|(di, _)| *di == i) {
                    match rb {
                        Ok(()) => details.push(format!("'{}': restored to original", st.rel)),
                        Err(re) => details.push(format!("'{}': STILL MODIFIED (rollback failed: {re})", st.rel)),
                    }
                } else if i == idx {
                    details.push(format!("'{}': untouched (rename failed: {e})", st.rel));
                } else {
                    details.push(format!("'{}': untouched (not attempted)", st.rel));
                }
            }
            return Err(format!("cannot rename '{}' into place: {e}; incomplete rollback: {}", states[idx].rel, details.join("; ")));
        }
        applied.push(idx);
    }
    Ok(())
}

fn write_staged_file(tmp: &Path, bytes: &[u8], mode: Option<u32>) -> Result<(), String> {
    {
        let mut opts = OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        if let Some(m) = mode {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(m);
        }
        let mut f = opts.open(tmp).map_err(|e| e.to_string())?;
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

fn cleanup_staged(staged: &[(PathBuf, PathBuf)]) {
    for (tmp, _) in staged {
        let _ = fs::remove_file(tmp);
    }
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

fn op_check(args: &Value) -> Result<Value, String> {
    let root_raw = args.get("root").and_then(|v| v.as_str()).ok_or_else(|| "missing required field 'root'".to_string())?;
    let root = canonical_root(root_raw)?;

    let files_arr = args.get("files").and_then(|v| v.as_array()).ok_or_else(|| "missing required array 'files'".to_string())?;

    let mut out_files: Vec<Value> = Vec::with_capacity(files_arr.len());
    for (idx, item) in files_arr.iter().enumerate() {
        let raw_path = item.as_str().ok_or_else(|| format!("files[{idx}] must be a string"))?;
        let full = safe_inside(&root, raw_path, false)?;
        let rel = rel_slash(&root, &full);
        let (text, _) = read_checked_text(&full, &rel)?;
        let res = check_source(&full, &text);
        let issues: Vec<Value> = res
            .issues
            .into_iter()
            .map(|iss| {
                json!({
                    "line": iss.line,
                    "col": iss.col,
                    "why": iss.why,
                })
            })
            .collect();
        out_files.push(json!({
            "path": rel,
            "lang": res.lang,
            "whole": res.whole,
            "issues": issues,
        }));
    }

    Ok(json!({
        "ok": true,
        "files": out_files,
    }))
}

fn op_undo(args: &Value) -> Result<Value, String> {
    let root_raw = args.get("root").and_then(|v| v.as_str()).ok_or_else(|| "missing required field 'root'".to_string())?;
    let root = canonical_root(root_raw)?;
    let id = args.get("id").and_then(|v| v.as_str()).ok_or_else(|| "missing required field 'id'".to_string())?;

    let restored = restore_snapshot(&root, id)?;
    let files: Vec<Value> = restored
        .into_iter()
        .map(|r| {
            json!({
                "path": r.path,
                "removed": r.removed,
            })
        })
        .collect();

    Ok(json!({
        "ok": true,
        "id": id,
        "files": files,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn p02_multi_file_rename_failure_rolls_back_first_file() {
        let base = std::env::temp_dir().join(format!("meridian-edit-p02-rb-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let root = base.join("proj");
        fs::create_dir_all(&root).unwrap();
        let a_path = root.join("a.txt");
        let b_path = root.join("b.txt");
        fs::write(&a_path, b"orig-a\n").unwrap();
        fs::write(&b_path, b"orig-b\n").unwrap();

        let st_a = FileState {
            full: a_path.clone(),
            rel: "a.txt".to_string(),
            existed_before: true,
            old_bytes: b"orig-a\n".to_vec(),
            old_mode: get_unix_mode(&a_path),
            old_whole: true,
            orig_text: "orig-a\n".to_string(),
            cur_text: "new-a\n".to_string(),
            edits_applied: Vec::new(),
        };
        let st_b = FileState {
            full: b_path.clone(),
            rel: "b.txt".to_string(),
            existed_before: true,
            old_bytes: b"orig-b\n".to_vec(),
            old_mode: get_unix_mode(&b_path),
            old_whole: true,
            orig_text: "orig-b\n".to_string(),
            cur_text: "new-b\n".to_string(),
            edits_applied: Vec::new(),
        };

        let mut call = 0usize;
        let err = commit_staged_with(&root, "test-id-1", &[&st_a, &st_b], |tmp, dst| {
            call += 1;
            if call == 1 {
                fs::rename(tmp, dst)
            } else {
                Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "simulated 2nd rename failure"))
            }
        })
        .expect_err("2nd rename failure must return Err");

        assert!(err.contains("rolled back"), "err: {err}");
        assert_eq!(fs::read_to_string(&a_path).unwrap(), "orig-a\n", "first file must be rolled back");
        assert_eq!(fs::read_to_string(&b_path).unwrap(), "orig-b\n", "second file must stay untouched");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn p02_multi_file_rollback_failure_reports_each_file_state() {
        let base = std::env::temp_dir().join(format!("meridian-edit-p02-rbfail-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let root = base.join("proj");
        let dir_a = root.join("dir_a");
        let dir_b = root.join("dir_b");
        fs::create_dir_all(&dir_a).unwrap();
        fs::create_dir_all(&dir_b).unwrap();
        let a_path = dir_a.join("a.txt");
        let b_path = dir_b.join("b.txt");
        fs::write(&a_path, b"orig-a\n").unwrap();
        fs::write(&b_path, b"orig-b\n").unwrap();

        let st_a = FileState {
            full: a_path.clone(),
            rel: "dir_a/a.txt".to_string(),
            existed_before: true,
            old_bytes: b"orig-a\n".to_vec(),
            old_mode: get_unix_mode(&a_path),
            old_whole: true,
            orig_text: "orig-a\n".to_string(),
            cur_text: "new-a\n".to_string(),
            edits_applied: Vec::new(),
        };
        let st_b = FileState {
            full: b_path.clone(),
            rel: "dir_b/b.txt".to_string(),
            existed_before: true,
            old_bytes: b"orig-b\n".to_vec(),
            old_mode: get_unix_mode(&b_path),
            old_whole: true,
            orig_text: "orig-b\n".to_string(),
            cur_text: "new-b\n".to_string(),
            edits_applied: Vec::new(),
        };

        let mut call = 0usize;
        let dir_a_lock = dir_a.clone();
        let err = commit_staged_with(&root, "test-id-2", &[&st_a, &st_b], |tmp, dst| {
            call += 1;
            if call == 1 {
                fs::rename(tmp, dst)?;
                // its folder is gone, so a.txt cannot be put back either
                fs::rename(&dir_a_lock, root.join("moved"))
            } else {
                Err(std::io::Error::new(std::io::ErrorKind::PermissionDenied, "simulated 2nd rename failure"))
            }
        })
        .expect_err("must report incomplete rollback");

        assert!(err.contains("dir_a/a.txt") && err.contains("STILL MODIFIED"), "must report dir_a/a.txt state: {err}");
        assert!(err.contains("dir_b/b.txt") && err.contains("untouched"), "must report dir_b/b.txt state: {err}");
        let _ = fs::remove_dir_all(&base);
    }
}
