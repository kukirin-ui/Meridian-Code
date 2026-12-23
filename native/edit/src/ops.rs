//! Operation dispatch for `apply`, `check`, and `undo`.

use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::check::check_source;
use crate::diff::unified_diff;
use crate::matcher::{apply_single_edit, Nearest};
use crate::patch::parse_unified_diff;
use crate::path::{canonical_root, read_checked_text, rel_slash, safe_inside, MAX_FILE_BYTES};
use crate::undo::{restore_snapshot, save_snapshot, UndoFileRecord};
use sha::sha256_hex;

/// Dispatches an operation by name.
pub fn dispatch(op: &str, args: &Value) -> Result<Value, String> {
    match op {
        "apply" => op_apply(args),
        "check" => op_check(args),
        "undo" => op_undo(args),
        _ => Err(format!(
            "unknown op '{op}'; expected one of: apply, check, undo"
        )),
    }
}

struct EditSpec {
    path: String,
    search: String,
    replace: String,
    is_new_file: bool,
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
}

fn op_apply(args: &Value) -> Result<Value, String> {
    let root_raw = args
        .get("root")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'root'".to_string())?;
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
        if spec.is_new_file && !st.existed_before && st.cur_text.is_empty() && spec.search.is_empty()
        {
            let lines = spec.replace.lines().count().max(1);
            st.cur_text = if spec.replace.is_empty() {
                String::new()
            } else {
                format!("{}\n", spec.replace)
            };
            st.edits_applied.push(AppliedRecord {
                how: "new_file",
                similarity: 1.0,
                start_line: 1,
                end_line: lines,
            });
            continue;
        }

        match apply_single_edit(&st.rel, &st.cur_text, &spec.search, &spec.replace) {
            Ok(matched) => {
                if matched.new_text.len() as u64 > MAX_FILE_BYTES {
                    return Err(format!(
                        "refused: edited '{}' would exceed the 4 MB limit",
                        st.rel
                    ));
                }
                st.cur_text = matched.new_text;
                st.edits_applied.push(AppliedRecord {
                    how: matched.how,
                    similarity: matched.similarity,
                    start_line: matched.start_line,
                    end_line: matched.end_line,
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
            let first = &post_check.issues[0];
            let why = format!(
                "refused: edit breaks '{}' at line {} col {} ({})",
                st.rel, first.line, first.col, first.why
            );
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
        let min_sim = st
            .edits_applied
            .iter()
            .map(|e| e.similarity)
            .fold(1.0f64, f64::min);
        let start_line = st
            .edits_applied
            .iter()
            .map(|e| e.start_line)
            .min()
            .unwrap_or(first.start_line);
        let end_line = st
            .edits_applied
            .iter()
            .map(|e| e.end_line)
            .max()
            .unwrap_or(first.end_line);

        file_results.push(json!({
            "path": st.rel,
            "how": first.how,
            "similarity": min_sim,
            "start_line": start_line,
            "end_line": end_line,
            "diff": diff,
        }));
    }

    if dry {
        return Ok(json!({
            "ok": true,
            "dry": true,
            "id": Value::Null,
            "files": file_results,
        }));
    }

    // Save undo record before modifying any file on disk.
    let undo_records: Vec<UndoFileRecord> = order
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

    // Stage every file into a temp file in its target directory first.
    let mut staged: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(order.len());
    for (idx, full) in order.iter().enumerate() {
        let st = &states[full];
        let parent = st
            .full
            .parent()
            .ok_or_else(|| format!("missing parent directory for '{}'", st.rel))?;
        if !parent.exists() {
            if let Err(e) = fs::create_dir_all(parent) {
                cleanup_staged(&staged);
                return Err(format!("cannot create directory for '{}': {e}", st.rel));
            }
        }
        let tmp = parent.join(format!(
            ".meridian-edit-{}-{}-{}.tmp",
            std::process::id(),
            undo_id,
            idx
        ));
        if let Err(e) = write_staged_file(&tmp, st.cur_text.as_bytes(), st.old_mode) {
            cleanup_staged(&staged);
            return Err(format!("cannot write temp file for '{}': {e}", st.rel));
        }
        staged.push((tmp, st.full.clone()));
    }

    // Rename all staged temp files into place.
    for (tmp, dst) in &staged {
        if let Err(e) = fs::rename(tmp, dst) {
            cleanup_staged(&staged);
            return Err(format!("cannot rename temp file into place: {e}"));
        }
    }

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
        let patch_str = args
            .get("patch")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "'patch' must be a string".to_string())?;
        let parsed = parse_unified_diff(patch_str)?;
        return Ok(parsed
            .into_iter()
            .map(|p| EditSpec {
                path: p.path,
                search: p.search,
                replace: p.replace,
                is_new_file: p.is_new_file,
            })
            .collect());
    }
    if has_edits {
        let arr = args
            .get("edits")
            .and_then(|v| v.as_array())
            .ok_or_else(|| "'edits' must be an array".to_string())?;
        let mut out = Vec::with_capacity(arr.len());
        for (idx, item) in arr.iter().enumerate() {
            let path = item
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("edit[{idx}] is missing string 'path'"))?
                .to_string();
            let search = item
                .get("search")
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("edit[{idx}] is missing string 'search'"))?
                .to_string();
            let replace = item
                .get("replace")
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("edit[{idx}] is missing string 'replace'"))?
                .to_string();
            out.push(EditSpec {
                path,
                search,
                replace,
                is_new_file: false,
            });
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

fn write_staged_file(tmp: &Path, bytes: &[u8], mode: Option<u32>) -> Result<(), String> {
    {
        let mut f = fs::File::create(tmp).map_err(|e| e.to_string())?;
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
    let root_raw = args
        .get("root")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'root'".to_string())?;
    let root = canonical_root(root_raw)?;

    let files_arr = args
        .get("files")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "missing required array 'files'".to_string())?;

    let mut out_files: Vec<Value> = Vec::with_capacity(files_arr.len());
    for (idx, item) in files_arr.iter().enumerate() {
        let raw_path = item
            .as_str()
            .ok_or_else(|| format!("files[{idx}] must be a string"))?;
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
    let root_raw = args
        .get("root")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'root'".to_string())?;
    let root = canonical_root(root_raw)?;
    let id = args
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'id'".to_string())?;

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
