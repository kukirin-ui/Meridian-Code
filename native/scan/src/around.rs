//! Whole-function/class context extraction for debugger stack traces and compiler errors (`around`).

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::{json, Value};

use crate::cache::{load_or_refresh, FileEntry};
use crate::graph::{langs_compatible, symbol_rarity, UseGraph};
use crate::lang::Lang;
use crate::lexer::{lex, Tok, TokKind};
use crate::path::{folder_of, inside, is_test_or_mock_path, rel_slash};

#[derive(Clone, Debug)]
struct SpanDef {
    name: String,
    kind: String,
    start_line: u32,
    end_line: u32,
}

#[derive(Clone, Debug)]
struct AroundItem {
    role: &'static str,
    file: String,
    name: String,
    kind: String,
    start_line: u32,
    end_line: u32,
    code: String,
    score: f64,
}

pub fn op_around(args: &Value) -> Result<Value, String> {
    let raw_root = args
        .get("root")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "missing required field 'root'".to_string())?;
    let root = crate::path::canonical_root(raw_root)?;

    let places_arr = args
        .get("places")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "missing required field 'places'".to_string())?;
    if places_arr.is_empty() {
        return Err("'places' must contain at least one {path, line} entry".to_string());
    }

    let budget = args
        .get("budget")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize)
        .unwrap_or(8000)
        .max(1);

    let mut places: Vec<(String, u32)> = Vec::with_capacity(places_arr.len());
    for entry in places_arr {
        let raw_path = entry
            .get("path")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "each place needs a 'path' string".to_string())?;
        let line = entry
            .get("line")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "each place needs a 'line' number".to_string())?
            as u32;
        if line == 0 {
            return Err("line numbers are 1-based".to_string());
        }
        let resolved = inside(&root, raw_path)?;
        let rel = rel_slash(&root, &resolved)
            .ok_or_else(|| format!("outside the project folder: {raw_path}"))?;
        places.push((rel, line));
    }

    let (index, _) = load_or_refresh(&root)?;
    let graph = UseGraph::build(&index);

    let path_to_idx: HashMap<&str, usize> = index
        .files
        .iter()
        .enumerate()
        .map(|(i, f)| (f.path.as_str(), i))
        .collect();

    let mut def_to_files: HashMap<&str, Vec<usize>> = HashMap::new();
    for (i, f) in index.files.iter().enumerate() {
        let mut seen = HashSet::new();
        for d in &f.defs {
            if seen.insert(d.name.as_str()) {
                def_to_files.entry(d.name.as_str()).or_default().push(i);
            }
        }
    }

    let mut text_cache: HashMap<usize, Vec<String>> = HashMap::new();
    let mut span_cache: HashMap<usize, Vec<SpanDef>> = HashMap::new();

    let focus_is_test = places.iter().any(|(p, _)| is_test_or_mock_path(p));

    let mut candidates: Vec<AroundItem> = Vec::new();
    let mut target_keys: HashSet<(usize, u32, u32)> = HashSet::new();

    for (place_rank, (rel, line)) in places.iter().enumerate() {
        let Some(&file_idx) = path_to_idx.get(rel.as_str()) else {
            continue;
        };
        let spans = get_file_spans(&root, &index.files[file_idx], file_idx, &mut text_cache, &mut span_cache);
        let lines = text_cache.get(&file_idx).map(|v| v.as_slice()).unwrap_or(&[]);
        if lines.is_empty() {
            continue;
        }

        // 1. Enclosing whole function or class containing `line`
        let target_span = find_enclosing_span(&spans, *line).cloned().unwrap_or_else(|| {
            let max_ln = lines.len() as u32;
            let clamped = (*line).min(max_ln).max(1);
            let s = clamped.saturating_sub(5).max(1);
            let e = (clamped + 5).min(max_ln);
            SpanDef {
                name: format!("line:{clamped}"),
                kind: "block".to_string(),
                start_line: s,
                end_line: e,
            }
        });

        let code = slice_lines(lines, target_span.start_line, target_span.end_line);
        target_keys.insert((file_idx, target_span.start_line, target_span.end_line));
        candidates.push(AroundItem {
            role: "target",
            file: index.files[file_idx].path.clone(),
            name: target_span.name.clone(),
            kind: target_span.kind.clone(),
            start_line: target_span.start_line,
            end_line: target_span.end_line,
            code,
            score: 10_000.0 - (place_rank as f64) * 10.0,
        });

        // 2. Callers: functions/methods in the repo that reference `target_span.name`
        if target_span.kind != "block" {
            if let Some(sym_id) = index.sym_id(&target_span.name) {
                let rarity = symbol_rarity(
                    graph
                        .symbol_def_files
                        .get(&target_span.name)
                        .copied()
                        .unwrap_or(1),
                );
                let target_folder = folder_of(&index.files[file_idx].path);

                for (caller_fi, cf) in index.files.iter().enumerate() {
                    let Some(use_lns) = cf.get_use(sym_id) else {
                        continue;
                    };
                    if caller_fi != file_idx
                        && !langs_compatible(
                            index.files[file_idx].lang.as_deref(),
                            cf.lang.as_deref(),
                        )
                    {
                        continue;
                    }
                    let caller_spans = get_file_spans(
                        &root,
                        &index.files[caller_fi],
                        caller_fi,
                        &mut text_cache,
                        &mut span_cache,
                    );
                    let caller_lines = text_cache
                        .get(&caller_fi)
                        .map(|v| v.as_slice())
                        .unwrap_or(&[]);

                    let mut seen_caller_spans = HashSet::new();
                    for &uln in use_lns {
                        if caller_fi == file_idx
                            && uln >= target_span.start_line
                            && uln <= target_span.end_line
                        {
                            continue;
                        }
                        if let Some(csp) = find_enclosing_span(&caller_spans, uln) {
                            let key = (caller_fi, csp.start_line, csp.end_line);
                            if target_keys.contains(&key) || !seen_caller_spans.insert(key) {
                                continue;
                            }
                            let loc = if caller_fi == file_idx {
                                4.0
                            } else if graph.import_targets[caller_fi].contains(&file_idx) {
                                3.0
                            } else if folder_of(&cf.path) == target_folder {
                                2.0
                            } else {
                                1.0
                            };
                            let mut sc = 50.0 * rarity * loc;
                            if !focus_is_test && is_test_or_mock_path(&cf.path) {
                                sc *= 0.35;
                            }
                            let ccode = slice_lines(caller_lines, csp.start_line, csp.end_line);
                            candidates.push(AroundItem {
                                role: "caller",
                                file: cf.path.clone(),
                                name: csp.name.clone(),
                                kind: csp.kind.clone(),
                                start_line: csp.start_line,
                                end_line: csp.end_line,
                                code: ccode,
                                score: sc,
                            });
                        }
                    }
                }
            }
        }

        // 3. Definitions used inside the target span (callees)
        let f_entry = &index.files[file_idx];
        let src_folder = folder_of(&f_entry.path);
        let mut used_in_body: Vec<(&str, usize)> = Vec::new();
        for sp in &f_entry.use_spans {
            let s = sp.start as usize;
            let e = s + sp.len as usize;
            let hits = f_entry.use_lines[s..e]
                .iter()
                .filter(|&&ln| ln >= target_span.start_line && ln <= target_span.end_line)
                .count();
            if hits > 0 {
                let sym = index.sym_name(sp.sym_id);
                if sym != target_span.name {
                    used_in_body.push((sym, hits));
                }
            }
        }

        for (sym, hits) in used_in_body {
            let Some(def_files) = def_to_files.get(sym) else {
                continue;
            };
            let rarity = symbol_rarity(def_files.len());
            if rarity < 0.02 {
                continue;
            }
            // Pick best candidate definition file by locality (same file > imported > same folder > other)
            let mut best_target: Option<(usize, f64)> = None;
            for &dfi in def_files {
                if dfi != file_idx
                    && !langs_compatible(f_entry.lang.as_deref(), index.files[dfi].lang.as_deref())
                {
                    continue;
                }
                let loc = if dfi == file_idx {
                    8.0
                } else if graph.import_targets[file_idx].contains(&dfi) {
                    4.0
                } else if folder_of(&index.files[dfi].path) == src_folder {
                    2.0
                } else {
                    0.5
                };
                if best_target.map_or(true, |(_, bl)| loc > bl) {
                    best_target = Some((dfi, loc));
                }
            }
            let Some((dfi, loc)) = best_target else {
                continue;
            };
            let callee_spans = get_file_spans(
                &root,
                &index.files[dfi],
                dfi,
                &mut text_cache,
                &mut span_cache,
            );
            let callee_lines = text_cache.get(&dfi).map(|v| v.as_slice()).unwrap_or(&[]);
            if let Some(dsp) = callee_spans.iter().find(|s| s.name == sym) {
                let key = (dfi, dsp.start_line, dsp.end_line);
                if target_keys.contains(&key) {
                    continue;
                }
                let mut sc = 40.0 * rarity * loc * (1.0 + hits as f64).ln();
                if !focus_is_test && is_test_or_mock_path(&index.files[dfi].path) {
                    sc *= 0.35;
                }
                let dcode = slice_lines(callee_lines, dsp.start_line, dsp.end_line);
                candidates.push(AroundItem {
                    role: "callee",
                    file: index.files[dfi].path.clone(),
                    name: dsp.name.clone(),
                    kind: dsp.kind.clone(),
                    start_line: dsp.start_line,
                    end_line: dsp.end_line,
                    code: dcode,
                    score: sc,
                });
            }
        }
    }

    // Sort highest priority first (targets first, then best callers/callees), deduplicate
    candidates.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.file.cmp(&b.file))
            .then_with(|| a.start_line.cmp(&b.start_line))
    });

    let mut seen_out: HashSet<(String, u32, u32)> = HashSet::new();
    let mut chosen: Vec<Value> = Vec::new();
    let mut used_chars = 0usize;
    let mut truncated = false;

    for item in candidates {
        let key = (item.file.clone(), item.start_line, item.end_line);
        if !seen_out.insert(key) {
            continue;
        }
        let item_len = item.code.len();
        // Whole-function boundary rule: NEVER cut in the middle of a function
        if used_chars + item_len > budget {
            truncated = true;
            continue;
        }
        used_chars += item_len;
        chosen.push(json!({
            "role": item.role,
            "file": item.file,
            "name": item.name,
            "kind": item.kind,
            "start_line": item.start_line,
            "end_line": item.end_line,
            "code": item.code,
        }));
    }

    let places_json: Vec<Value> = places
        .into_iter()
        .map(|(p, l)| json!({ "path": p, "line": l }))
        .collect();

    Ok(json!({
        "ok": true,
        "places": places_json,
        "items": chosen,
        "chars": used_chars,
        "budget": budget,
        "truncated": truncated,
    }))
}

fn get_file_spans(
    root: &Path,
    entry: &FileEntry,
    file_idx: usize,
    text_cache: &mut HashMap<usize, Vec<String>>,
    span_cache: &mut HashMap<usize, Vec<SpanDef>>,
) -> Vec<SpanDef> {
    if let Some(cached) = span_cache.get(&file_idx) {
        return cached.clone();
    }
    let raw = fs::read_to_string(root.join(&entry.path)).unwrap_or_default();
    let lines: Vec<String> = raw.lines().map(|s| s.to_string()).collect();
    let lang = entry.lang.as_deref().and_then(Lang::from_name);
    let toks = lang.map(|l| lex(&raw, l));

    let mut spans = Vec::with_capacity(entry.defs.len());
    for d in &entry.defs {
        let end_line = compute_end_line(&lines, toks.as_deref(), d.line, lang);
        spans.push(SpanDef {
            name: d.name.clone(),
            kind: d.kind.clone(),
            start_line: d.line,
            end_line: end_line.max(d.line),
        });
    }
    text_cache.insert(file_idx, lines);
    span_cache.insert(file_idx, spans.clone());
    spans
}

/// Finds the tightest enclosing definition span containing `line`.
fn find_enclosing_span(spans: &[SpanDef], line: u32) -> Option<&SpanDef> {
    spans
        .iter()
        .filter(|s| line >= s.start_line && line <= s.end_line)
        .min_by_key(|s| (s.end_line - s.start_line, std::cmp::Reverse(s.start_line)))
}

fn slice_lines(lines: &[String], start_line: u32, end_line: u32) -> String {
    let s = start_line.saturating_sub(1) as usize;
    let e = (end_line as usize).min(lines.len());
    if s >= e {
        return String::new();
    }
    lines[s..e].join("\n")
}

/// Computes the 1-based end line of a definition starting at `start_line`.
fn compute_end_line(
    lines: &[String],
    toks: Option<&[Tok]>,
    start_line: u32,
    lang: Option<Lang>,
) -> u32 {
    let max_line = lines.len() as u32;
    if start_line == 0 || start_line > max_line {
        return start_line;
    }
    match lang {
        Some(Lang::Python) => compute_python_end(lines, start_line),
        Some(Lang::Ruby | Lang::Lua) => {
            if let Some(t) = toks {
                compute_end_keyword_end(t, start_line, lang == Some(Lang::Lua))
            } else {
                start_line
            }
        }
        Some(_) => {
            if let Some(t) = toks {
                compute_brace_end(t, start_line)
            } else {
                start_line
            }
        }
        None => start_line,
    }
}

fn compute_python_end(lines: &[String], start_line: u32) -> u32 {
    let start_idx = (start_line - 1) as usize;
    let base_indent = leading_indent(&lines[start_idx]);
    let mut last_body = start_line;
    let mut i = start_idx + 1;
    while i < lines.len() {
        let trimmed = lines[i].trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            i += 1;
            continue;
        }
        let ind = leading_indent(&lines[i]);
        if ind <= base_indent {
            break;
        }
        last_body = (i + 1) as u32;
        i += 1;
    }
    last_body
}

fn leading_indent(s: &str) -> usize {
    s.bytes()
        .take_while(|&b| b == b' ' || b == b'\t')
        .map(|b| if b == b'\t' { 4 } else { 1 })
        .sum()
}

fn compute_brace_end(toks: &[Tok], start_line: u32) -> u32 {
    let mut depth = 0i32;
    let mut seen_open = false;
    for tok in toks {
        if tok.line < start_line {
            continue;
        }
        if !seen_open && tok.line > start_line + 8 {
            return start_line;
        }
        if tok.kind == TokKind::Punct {
            if tok.text == "{" {
                depth += 1;
                seen_open = true;
            } else if tok.text == "}" && seen_open {
                depth -= 1;
                if depth == 0 {
                    return tok.line;
                }
            } else if !seen_open && tok.text == ";" {
                return tok.line;
            }
        }
    }
    start_line
}

fn compute_end_keyword_end(toks: &[Tok], start_line: u32, is_lua: bool) -> u32 {
    let mut depth = 0i32;
    let mut started = false;
    for tok in toks {
        if tok.line < start_line {
            continue;
        }
        if tok.kind == TokKind::Ident {
            let opens = if is_lua {
                matches!(tok.text.as_str(), "function" | "if" | "for" | "while" | "do")
            } else {
                matches!(
                    tok.text.as_str(),
                    "def" | "class" | "module" | "do" | "if" | "unless" | "case" | "while" | "until" | "begin"
                )
            };
            if opens {
                depth += 1;
                started = true;
            } else if tok.text == "end" && started {
                depth -= 1;
                if depth <= 0 {
                    return tok.line;
                }
            }
        }
    }
    start_line
}
