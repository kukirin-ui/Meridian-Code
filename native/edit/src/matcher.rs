//! Six-step search/replace matcher with indentation/EOL preservation and top-3 nearest hints.

use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug)]
pub struct Nearest {
    pub path: String,
    pub start_line: usize, // 1-based
    pub end_line: usize,   // 1-based inclusive
    pub similarity: f64,
    pub text: String,
}

#[derive(Clone, Debug)]
pub struct MatchSuccess {
    pub how: &'static str,
    pub similarity: f64,
    pub start_line: usize, // 1-based
    pub end_line: usize,   // 1-based inclusive
    pub new_text: String,
    pub notes: Vec<String>,
}

#[derive(Clone, Debug)]
pub struct MatchFailure {
    pub why: String,
    pub nearest: Vec<Nearest>,
}

struct FileLine<'a> {
    start: usize,
    content_end: usize,
    content: &'a str,
    eol: &'static str,
}

struct FileLines<'a> {
    text: &'a str,
    lines: Vec<FileLine<'a>>,
    eol: &'static str,
    uses_tabs: bool,
    indent_width: usize,
}

impl<'a> FileLines<'a> {
    fn parse(text: &'a str) -> Self {
        let bytes = text.as_bytes();
        let mut lines = Vec::new();
        let mut start = 0usize;
        let mut crlf_count = 0usize;
        let mut lf_count = 0usize;

        let mut i = 0usize;
        while i < bytes.len() {
            if bytes[i] == b'\n' {
                let (content_end, line_eol) = if i > start && bytes[i - 1] == b'\r' {
                    crlf_count += 1;
                    (i - 1, "\r\n")
                } else {
                    lf_count += 1;
                    (i, "\n")
                };
                lines.push(FileLine { start, content_end, content: &text[start..content_end], eol: line_eol });
                start = i + 1;
            }
            i += 1;
        }
        if start < bytes.len() || lines.is_empty() {
            let content_end = if bytes.len() > start && bytes[bytes.len() - 1] == b'\r' { bytes.len() - 1 } else { bytes.len() };
            lines.push(FileLine { start, content_end, content: &text[start..content_end], eol: "" });
        }

        let eol = if crlf_count > lf_count { "\r\n" } else { "\n" };
        let (uses_tabs, indent_width) = detect_file_indent(&lines);

        Self { text, lines, eol, uses_tabs, indent_width }
    }

    fn line_for_byte(&self, byte_pos: usize) -> usize {
        // Returns 1-based line number containing byte_pos.
        match self.lines.binary_search_by_key(&byte_pos, |l| l.start) {
            Ok(idx) => idx + 1,
            Err(idx) => idx.max(1),
        }
    }

    fn span_text(&self, start_idx: usize, end_idx: usize) -> String {
        let s = self.lines[start_idx].start;
        let e = self.lines[end_idx].content_end;
        let raw = &self.text[s..e];
        truncate_snippet(raw, 15, 1000)
    }

    fn replace_line_span(&self, start_idx: usize, end_idx: usize, replacement: &str) -> String {
        let s = self.lines[start_idx].start;
        let e = self.lines[end_idx].content_end;
        let mut out = String::with_capacity(self.text.len() + replacement.len());
        out.push_str(&self.text[..s]);
        out.push_str(replacement);
        out.push_str(&self.text[e..]);
        out
    }

    fn delete_line_span(&self, start_idx: usize, end_idx: usize) -> String {
        let s = self.lines[start_idx].start;
        let after_eol = self.lines[end_idx].content_end + self.lines[end_idx].eol.len();
        if after_eol <= self.text.len() && !self.lines[end_idx].eol.is_empty() {
            let mut out = String::with_capacity(self.text.len());
            out.push_str(&self.text[..s]);
            out.push_str(&self.text[after_eol..]);
            out
        } else if start_idx > 0 {
            let prev_end = self.lines[start_idx - 1].content_end;
            let e = self.lines[end_idx].content_end;
            let mut out = String::with_capacity(self.text.len());
            out.push_str(&self.text[..prev_end]);
            out.push_str(&self.text[e..]);
            out
        } else {
            let e = self.lines[end_idx].content_end;
            self.text[e..].to_string()
        }
    }
}

fn detect_file_indent(lines: &[FileLine<'_>]) -> (bool, usize) {
    let mut tab_lines = 0usize;
    let mut space_lines = 0usize;
    let mut space_diffs: HashMap<usize, usize> = HashMap::new();
    let mut prev_spaces = 0usize;

    for l in lines.iter().take(500) {
        if l.content.trim().is_empty() {
            continue;
        }
        if l.content.starts_with('\t') {
            tab_lines += 1;
        } else if l.content.starts_with(' ') {
            space_lines += 1;
            let sp = l.content.bytes().take_while(|&b| b == b' ').count();
            if sp > prev_spaces {
                let d = sp - prev_spaces;
                if matches!(d, 2 | 4 | 8) {
                    *space_diffs.entry(d).or_insert(0) += 1;
                }
            }
            prev_spaces = sp;
        } else {
            prev_spaces = 0;
        }
    }

    let uses_tabs = tab_lines > space_lines;
    let indent_width = space_diffs.into_iter().max_by_key(|&(_, c)| c).map(|(w, _)| w).unwrap_or(4);
    (uses_tabs, indent_width)
}

fn split_logical_lines(s: &str) -> Vec<&str> {
    let mut out: Vec<&str> = s.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).collect();
    if s.ends_with('\n') && out.last().is_some_and(|l| l.is_empty()) {
        out.pop();
    }
    out
}

fn truncate_snippet(s: &str, max_lines: usize, max_chars: usize) -> String {
    let mut out = String::new();
    for (idx, line) in s.lines().enumerate() {
        if idx >= max_lines {
            out.push_str("\n...");
            break;
        }
        if idx > 0 {
            out.push('\n');
        }
        if out.len() + line.len() > max_chars {
            let rem = max_chars.saturating_sub(out.len());
            out.push_str(&line.chars().take(rem).collect::<String>());
            out.push_str("...");
            break;
        }
        out.push_str(line);
    }
    out
}

/// Attempts to locate `search` in `file_text` using the 6-step cascade and produce `new_text`.
pub fn apply_single_edit(rel_path: &str, file_text: &str, search: &str, replace: &str) -> Result<MatchSuccess, MatchFailure> {
    if search.is_empty() {
        return Err(MatchFailure { why: format!("search text is empty for '{rel_path}'"), nearest: Vec::new() });
    }

    let fl = FileLines::parse(file_text);

    // Step 1: exact substring match.
    {
        let hits: Vec<(usize, usize)> = file_text.match_indices(search).map(|(s, m)| (s, s + m.len())).collect();
        if hits.len() == 1 {
            let (s, e) = hits[0];
            let start_line = fl.line_for_byte(s);
            let end_line = fl.line_for_byte(e.saturating_sub(1).max(s));
            let normalized_replace = normalize_eol(replace, fl.eol);
            let mut new_text = String::with_capacity(file_text.len() + normalized_replace.len());
            new_text.push_str(&file_text[..s]);
            new_text.push_str(&normalized_replace);
            new_text.push_str(&file_text[e..]);
            return Ok(MatchSuccess { how: "exact", similarity: 1.0, start_line, end_line, new_text, notes: Vec::new() });
        }
        if hits.len() > 1 {
            let nearest = hits
                .iter()
                .take(3)
                .map(|&(s, e)| {
                    let sl = fl.line_for_byte(s);
                    let el = fl.line_for_byte(e.saturating_sub(1).max(s));
                    Nearest { path: rel_path.to_string(), start_line: sl, end_line: el, similarity: 1.0, text: truncate_snippet(&file_text[s..e], 15, 1000) }
                })
                .collect();
            return Err(MatchFailure {
                why: format!("search text matched {} places in '{}'; add surrounding lines to make it unique", hits.len(), rel_path),
                nearest,
            });
        }
    }

    let s_lines = split_logical_lines(search);
    let r_lines = split_logical_lines(replace);
    if s_lines.is_empty() {
        return Err(MatchFailure { why: format!("search text is empty for '{rel_path}'"), nearest: Vec::new() });
    }

    // Step 2: trailing spaces and line endings (CRLF preserved).
    if s_lines.len() <= fl.lines.len() {
        let mut hits: Vec<usize> = Vec::new();
        let m = s_lines.len();
        for i in 0..=(fl.lines.len() - m) {
            let mut ok = true;
            for j in 0..m {
                if fl.lines[i + j].content.trim_end_matches([' ', '\t']) != s_lines[j].trim_end_matches([' ', '\t']) {
                    ok = false;
                    break;
                }
            }
            if ok {
                hits.push(i);
            }
        }
        if hits.len() == 1 {
            let i = hits[0];
            let repl = r_lines.join(fl.eol);
            let new_text = fl.replace_line_span(i, i + m - 1, &repl);
            return Ok(MatchSuccess { how: "trailing", similarity: 1.0, start_line: i + 1, end_line: i + m, new_text, notes: Vec::new() });
        }
        if hits.len() > 1 {
            return Err(ambiguous_line_error(rel_path, &fl, &hits, m, 1.0));
        }
    }

    // Step 3: one common indentation shift (including tabs/spaces).
    if s_lines.len() <= fl.lines.len() {
        let m = s_lines.len();
        let mut hits: Vec<(usize, usize, i32)> = Vec::new(); // (start_idx, tab_width, delta_cols)
        for i in 0..=(fl.lines.len() - m) {
            if let Some((tw, delta)) = match_common_indent(&fl, i, &s_lines) {
                hits.push((i, tw, delta));
            }
        }
        if hits.len() == 1 {
            let (i, tw, delta) = hits[0];
            let (region_tabs, region_width) = detect_region_indent(&fl, i, i + m - 1);
            let repl = reindent_lines(&r_lines, tw, delta, region_tabs, region_width, fl.eol);
            let new_text = fl.replace_line_span(i, i + m - 1, &repl);
            return Ok(MatchSuccess { how: "indent", similarity: 0.98, start_line: i + 1, end_line: i + m, new_text, notes: Vec::new() });
        }
        if hits.len() > 1 {
            let starts: Vec<usize> = hits.iter().map(|h| h.0).collect();
            return Err(ambiguous_line_error(rel_path, &fl, &starts, m, 0.98));
        }
    }

    // Step 4: blank lines more or fewer.
    {
        let s_ne: Vec<&str> = s_lines.iter().copied().filter(|l| !l.trim().is_empty()).collect();
        if !s_ne.is_empty() {
            let f_ne: Vec<usize> = fl.lines.iter().enumerate().filter(|(_, l)| !l.content.trim().is_empty()).map(|(idx, _)| idx).collect();
            if s_ne.len() <= f_ne.len() {
                let mut hits: Vec<(usize, usize, usize, i32)> = Vec::new(); // (start, end, tw, delta)
                for p in 0..=(f_ne.len() - s_ne.len()) {
                    let mut trim_ok = true;
                    for k in 0..s_ne.len() {
                        if fl.lines[f_ne[p + k]].content.trim() != s_ne[k].trim() {
                            trim_ok = false;
                            break;
                        }
                    }
                    if !trim_ok {
                        continue;
                    }
                    let matched_file_lines: Vec<&str> = (0..s_ne.len()).map(|k| fl.lines[f_ne[p + k]].content).collect();
                    if let Some((tw, delta)) = constant_indent_shift(&matched_file_lines, &s_ne, fl.indent_width) {
                        hits.push((f_ne[p], f_ne[p + s_ne.len() - 1], tw, delta));
                    }
                }
                if hits.len() == 1 {
                    let (start_idx, end_idx, tw, delta) = hits[0];
                    let (region_tabs, region_width) = detect_region_indent(&fl, start_idx, end_idx);
                    let (new_text, notes) =
                        merged(rel_path, &fl, (start_idx, end_idx), (&s_lines, &r_lines), |l| reindent_lines(l, tw, delta, region_tabs, region_width, "\n"))?;
                    return Ok(MatchSuccess { how: "blank", similarity: 0.96, start_line: start_idx + 1, end_line: end_idx + 1, new_text, notes });
                }
                if hits.len() > 1 {
                    let nearest = hits
                        .iter()
                        .take(3)
                        .map(|&(s, e, _, _)| Nearest {
                            path: rel_path.to_string(),
                            start_line: s + 1,
                            end_line: e + 1,
                            similarity: 0.96,
                            text: fl.span_text(s, e),
                        })
                        .collect();
                    return Err(MatchFailure {
                        why: format!(
                            "search text matched {} places in '{}' ignoring blank lines; add surrounding lines to make it unique",
                            hits.len(),
                            rel_path
                        ),
                        nearest,
                    });
                }
            }
        }
    }

    // Step 5: "..." lines in search standing for untouched lines.
    if s_lines.iter().any(|l| l.trim() == "...") {
        match match_ellipsis(rel_path, &fl, &s_lines, &r_lines) {
            EllipsisOutcome::Matched(ok) => return Ok(ok),
            EllipsisOutcome::Ambiguous(err) => return Err(err),
            EllipsisOutcome::None => {}
        }
    }

    // Step 6: fuzzy nearest block by line similarity.
    let candidates = find_fuzzy_candidates(rel_path, &fl, &s_lines);
    let search_non_ws: usize = s_lines.iter().map(|l| l.bytes().filter(|b| !b.is_ascii_whitespace()).count()).sum();

    if let Some(best) = candidates.first() {
        let second_sim = candidates.get(1).map(|c| c.similarity).unwrap_or(0.0);
        let clear_margin = candidates.len() == 1 || (best.similarity - second_sim >= 0.03);
        if search_non_ws >= 15 && best.similarity >= 0.90 && clear_margin {
            let start_idx = best.start_line - 1;
            let end_idx = best.end_line - 1;
            let (tw, delta) = estimate_indent_delta(&fl, start_idx, end_idx, &s_lines);
            let (region_tabs, region_width) = detect_region_indent(&fl, start_idx, end_idx);
            let (new_text, notes) =
                merged(rel_path, &fl, (start_idx, end_idx), (&s_lines, &r_lines), |l| reindent_lines(l, tw, delta, region_tabs, region_width, "\n"))?;
            return Ok(MatchSuccess {
                how: "fuzzy",
                similarity: round4(best.similarity),
                start_line: best.start_line,
                end_line: best.end_line,
                new_text,
                notes,
            });
        }

        let why = if best.similarity >= 0.90 && !clear_margin {
            format!("refused: two places in '{}' are nearly equally close ({:.2} vs {:.2}); add more context", rel_path, best.similarity, second_sim)
        } else if search_non_ws < 15 && best.similarity >= 0.90 {
            format!("refused: search block in '{}' is too short for fuzzy matching; match it exactly or add more lines", rel_path)
        } else {
            format!("refused: search text not found in '{}' (best similarity {:.2} is below 0.90)", rel_path, best.similarity)
        };
        return Err(MatchFailure { why, nearest: candidates.into_iter().take(3).collect() });
    }

    Err(MatchFailure { why: format!("refused: search text not found in '{rel_path}'"), nearest: Vec::new() })
}

fn ambiguous_line_error(rel_path: &str, fl: &FileLines<'_>, starts: &[usize], len: usize, sim: f64) -> MatchFailure {
    let nearest = starts
        .iter()
        .take(3)
        .map(|&i| Nearest { path: rel_path.to_string(), start_line: i + 1, end_line: i + len, similarity: sim, text: fl.span_text(i, i + len - 1) })
        .collect();
    MatchFailure { why: format!("search text matched {} places in '{}'; add surrounding lines to make it unique", starts.len(), rel_path), nearest }
}

fn normalize_eol(s: &str, eol: &str) -> String {
    if eol == "\r\n" {
        // Normalize any \r\n or \n to \r\n.
        let mut out = String::with_capacity(s.len() + 16);
        let bytes = s.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'\r' && i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
                out.push_str("\r\n");
                i += 2;
            } else if bytes[i] == b'\n' {
                out.push_str("\r\n");
                i += 1;
            } else {
                // Safe UTF-8 slice up to next \r or \n.
                let start = i;
                while i < bytes.len() && bytes[i] != b'\n' && bytes[i] != b'\r' {
                    i += 1;
                }
                out.push_str(&s[start..i]);
                if i < bytes.len() && bytes[i] == b'\r' && (i + 1 >= bytes.len() || bytes[i + 1] != b'\n') {
                    out.push('\r');
                    i += 1;
                }
            }
        }
        out
    } else {
        s.replace("\r\n", "\n")
    }
}

fn indent_cols(line: &str, tab_width: usize) -> usize {
    let mut cols = 0usize;
    for b in line.bytes() {
        match b {
            b' ' => cols += 1,
            b'\t' => cols += tab_width,
            _ => break,
        }
    }
    cols
}

fn match_common_indent(fl: &FileLines<'_>, start: usize, s_lines: &[&str]) -> Option<(usize, i32)> {
    for (j, s_line) in s_lines.iter().enumerate() {
        if fl.lines[start + j].content.trim() != s_line.trim() {
            return None;
        }
    }
    let f_slice: Vec<&str> = (0..s_lines.len()).map(|j| fl.lines[start + j].content).collect();
    constant_indent_shift(&f_slice, s_lines, fl.indent_width)
}

fn constant_indent_shift(file_lines: &[&str], search_lines: &[&str], preferred_tw: usize) -> Option<(usize, i32)> {
    let mut widths = [preferred_tw, 4, 2, 8];
    // Deduplicate while preserving order.
    let mut tried = [0usize; 4];
    let mut n_tried = 0usize;

    for &tw in &widths {
        if tried[..n_tried].contains(&tw) {
            continue;
        }
        tried[n_tried] = tw;
        n_tried += 1;

        let mut common_delta: Option<i32> = None;
        let mut ok = true;
        for (fl, sl) in file_lines.iter().zip(search_lines.iter()) {
            if sl.trim().is_empty() {
                continue;
            }
            let fc = indent_cols(fl, tw) as i32;
            let sc = indent_cols(sl, tw) as i32;
            let d = fc - sc;
            match common_delta {
                None => common_delta = Some(d),
                Some(prev) if prev == d => {}
                Some(_) => {
                    ok = false;
                    break;
                }
            }
        }
        if ok {
            let _ = &mut widths;
            return Some((tw, common_delta.unwrap_or(0)));
        }
    }
    None
}

/// The block that was found but not copied exactly, with only what the edit changes changed (merge.rs).
fn merged(
    rel_path: &str,
    fl: &FileLines<'_>,
    (start, end): (usize, usize),
    (search, replace): (&[&str], &[&str]),
    indent: impl Fn(&[&str]) -> String,
) -> Result<(String, Vec<String>), MatchFailure> {
    // a few lines more on each side: the nearest block can begin or end one line off, and what is not touched stays
    let last_idx = fl.lines.len().saturating_sub(1);
    let (start, end) = (start.saturating_sub(4), (end + 4).min(last_idx));
    let file: Vec<&str> = fl.lines[start..=end].iter().map(|l| l.content).collect();
    let own = |l: &[&str]| -> Vec<String> {
        if l.is_empty() {
            Vec::new()
        } else {
            indent(l).split('\n').map(str::to_string).collect()
        }
    };
    let out = crate::merge::merge_with_notes(&file, &own(search), &own(replace), line_similarity).map_err(|why| MatchFailure {
        why: format!("refused: in '{rel_path}' {why}; copy the lines as they are"),
        nearest: vec![Nearest {
            path: rel_path.to_string(),
            start_line: start + 1,
            end_line: end + 1,
            similarity: round4(block_similarity(&file, search)),
            text: truncate_snippet(&fl.span_text(start, end), 40, 4000),
        }],
    })?;

    // Trim untouched prefix and suffix lines so surrounding lines stay byte-for-byte (preserving mixed EOLs).
    let mut prefix = 0usize;
    while prefix < file.len() && prefix < out.lines.len() && file[prefix] == out.lines[prefix].as_str() {
        prefix += 1;
    }
    let mut suffix = 0usize;
    while suffix < (file.len() - prefix)
        && suffix < (out.lines.len() - prefix)
        && file[file.len() - 1 - suffix] == out.lines[out.lines.len() - 1 - suffix].as_str()
    {
        suffix += 1;
    }

    let new_text = if prefix + suffix == file.len() && prefix + suffix == out.lines.len() {
        fl.text.to_string()
    } else if prefix + suffix == out.lines.len() {
        fl.delete_line_span(start + prefix, end - suffix)
    } else {
        let edit_start = start + prefix;
        let mid = &out.lines[prefix..out.lines.len() - suffix];
        // the line below says how lines end here; after the last line, the line above does
        let near = fl.lines.get(edit_start).map(|l| l.eol).filter(|e| !e.is_empty());
        let local_eol = near.or_else(|| edit_start.checked_sub(1).map(|i| fl.lines[i].eol).filter(|e| !e.is_empty())).unwrap_or(fl.eol);
        if prefix + suffix == file.len() {
            // nothing goes, lines only come in: before edit_start, or after the file's last line
            let new = mid.join(local_eol);
            match fl.lines.get(edit_start) {
                Some(l) => format!("{}{new}{local_eol}{}", &fl.text[..l.start], &fl.text[l.start..]),
                None if fl.lines[last_idx].eol.is_empty() => format!("{}{local_eol}{new}", fl.text),
                None => format!("{}{new}{local_eol}", fl.text),
            }
        } else {
            fl.replace_line_span(edit_start, end - suffix, &mid.join(local_eol))
        }
    };

    Ok((new_text, out.notes))
}

fn detect_region_indent(fl: &FileLines<'_>, start: usize, end: usize) -> (bool, usize) {
    let mut tabs = 0usize;
    let mut spaces = 0usize;
    for l in &fl.lines[start..=end] {
        if l.content.trim().is_empty() {
            continue;
        }
        if l.content.starts_with('\t') {
            tabs += 1;
        } else if l.content.starts_with(' ') {
            spaces += 1;
        }
    }
    let uses_tabs = if tabs == 0 && spaces == 0 { fl.uses_tabs } else { tabs > spaces };
    (uses_tabs, fl.indent_width)
}

fn estimate_indent_delta(fl: &FileLines<'_>, start: usize, end: usize, s_lines: &[&str]) -> (usize, i32) {
    let tw = fl.indent_width;
    // what most of the lines that are the same say; one line at the margin (a comment) decides nothing
    let mut votes: HashMap<i32, usize> = HashMap::new();
    for l in s_lines.iter().filter(|l| l.trim().len() > 3) {
        if let Some(f) = fl.lines[start..=end].iter().find(|f| f.content.trim() == l.trim()) {
            *votes.entry(indent_cols(f.content, tw) as i32 - indent_cols(l, tw) as i32).or_default() += 1;
        }
    }
    if let Some((&delta, _)) = votes.iter().max_by_key(|&(d, n)| (*n, -d.abs())) {
        return (tw, delta);
    }
    let f_min = fl.lines[start..=end].iter().filter(|l| !l.content.trim().is_empty()).map(|l| indent_cols(l.content, tw)).min().unwrap_or(0) as i32;
    let s_min = s_lines.iter().filter(|l| !l.trim().is_empty()).map(|l| indent_cols(l, tw)).min().unwrap_or(0) as i32;
    (tw, f_min - s_min)
}

fn reindent_lines(r_lines: &[&str], tw: usize, delta_cols: i32, uses_tabs: bool, indent_width: usize, eol: &str) -> String {
    let tab_unit = indent_width.max(1);
    let mut out_lines: Vec<String> = Vec::with_capacity(r_lines.len());
    for &line in r_lines {
        if line.trim().is_empty() {
            out_lines.push(String::new());
            continue;
        }
        let cur_cols = indent_cols(line, tw) as i32;
        let target_cols = (cur_cols + delta_cols).max(0) as usize;
        let body = line.trim_start_matches([' ', '\t']);
        let prefix = if uses_tabs {
            let n_tabs = target_cols / tab_unit;
            let rem_sp = target_cols % tab_unit;
            let mut p = String::with_capacity(n_tabs + rem_sp);
            for _ in 0..n_tabs {
                p.push('\t');
            }
            for _ in 0..rem_sp {
                p.push(' ');
            }
            p
        } else {
            " ".repeat(target_cols)
        };
        let mut s = String::with_capacity(prefix.len() + body.len());
        s.push_str(&prefix);
        s.push_str(body);
        out_lines.push(s);
    }
    out_lines.join(eol)
}

enum EllipsisOutcome {
    Matched(MatchSuccess),
    Ambiguous(MatchFailure),
    None,
}

fn match_ellipsis(rel_path: &str, fl: &FileLines<'_>, s_lines: &[&str], r_lines: &[&str]) -> EllipsisOutcome {
    let s_parts = split_on_ellipsis(s_lines);
    if s_parts.len() < 2 || s_parts.iter().any(|p| p.is_empty()) {
        return EllipsisOutcome::None;
    }

    // For each anchor chunk, find all matching line spans (start..=end, tw, delta).
    let mut anchor_hits: Vec<Vec<(usize, usize, usize, i32)>> = Vec::with_capacity(s_parts.len());
    for part in &s_parts {
        let mut hits = Vec::new();
        let m = part.len();
        if m <= fl.lines.len() {
            for i in 0..=(fl.lines.len() - m) {
                if let Some((tw, delta)) = match_common_indent(fl, i, part) {
                    hits.push((i, i + m - 1, tw, delta));
                }
            }
        }
        if hits.is_empty() {
            return EllipsisOutcome::None;
        }
        anchor_hits.push(hits);
    }

    // Precompute latest feasible start line at each anchor depth to prune impossible branches in O(hits).
    let mut max_start: Vec<usize> = vec![0; anchor_hits.len()];
    if let Some(last) = anchor_hits.last().and_then(|v| v.last()) {
        max_start[anchor_hits.len() - 1] = last.0;
    } else {
        return EllipsisOutcome::None;
    }
    for d in (0..anchor_hits.len() - 1).rev() {
        let next_max = max_start[d + 1];
        match anchor_hits[d].iter().rev().find(|h| h.1 < next_max) {
            Some(h) => max_start[d] = h.0,
            None => return EllipsisOutcome::None,
        }
    }

    // Enumerate ordered chains (capped at 4 and bounded in backtracking steps).
    const MAX_CHAIN_STEPS: usize = 50_000;
    let mut chains: Vec<Vec<(usize, usize, usize, i32)>> = Vec::new();
    let mut cur: Vec<(usize, usize, usize, i32)> = Vec::new();
    let mut steps = 0usize;
    collect_chains(&anchor_hits, &max_start, 0, 0, &mut cur, &mut chains, 4, &mut steps, MAX_CHAIN_STEPS);
    // one chain found before the steps ran out is not the only one there is
    if steps >= MAX_CHAIN_STEPS && chains.len() < 2 {
        return EllipsisOutcome::Ambiguous(MatchFailure {
            why: format!("refused: ellipsis search in '{}' has too many candidate combinations; add more specific context around '...'", rel_path),
            nearest: Vec::new(),
        });
    }

    if chains.is_empty() {
        return EllipsisOutcome::None;
    }
    if chains.len() > 1 {
        let nearest = chains
            .iter()
            .take(3)
            .map(|ch| {
                let s = ch.first().unwrap().0;
                let e = ch.last().unwrap().1;
                Nearest { path: rel_path.to_string(), start_line: s + 1, end_line: e + 1, similarity: 0.95, text: fl.span_text(s, e) }
            })
            .collect();
        return EllipsisOutcome::Ambiguous(MatchFailure {
            why: format!("ellipsis search matched multiple places in '{}'; add more context around '...'", rel_path),
            nearest,
        });
    }

    let chain = &chains[0];
    let first_start = chain[0].0;
    let last_end = chain[chain.len() - 1].1;

    let r_parts = split_on_ellipsis(r_lines);
    if r_parts.len() != s_parts.len() {
        return EllipsisOutcome::Ambiguous(MatchFailure {
            why: format!(
                "refused: '...' count in search ({}) does not match replace ({}) in '{}'; refusing to overwrite skipped lines",
                s_parts.len() - 1,
                r_parts.len() - 1,
                rel_path
            ),
            nearest: vec![Nearest {
                path: rel_path.to_string(),
                start_line: first_start + 1,
                end_line: last_end + 1,
                similarity: 0.95,
                text: fl.span_text(first_start, last_end),
            }],
        });
    }

    // Splice untouched file sections between consecutive anchors.
    let mut built = String::with_capacity(fl.text.len());
    built.push_str(&fl.text[..fl.lines[first_start].start]);
    for idx in 0..chain.len() {
        let (as_, ae, tw, delta) = chain[idx];
        let (region_tabs, region_width) = detect_region_indent(fl, as_, ae);
        let chunk = reindent_lines(&r_parts[idx], tw, delta, region_tabs, region_width, fl.eol);
        built.push_str(&chunk);
        if idx + 1 < chain.len() {
            let next_start = chain[idx + 1].0;
            // Keep everything between end of this anchor and start of next anchor verbatim.
            let gap_start = fl.lines[ae].content_end;
            let gap_end = fl.lines[next_start].start;
            built.push_str(&fl.text[gap_start..gap_end]);
        }
    }
    built.push_str(&fl.text[fl.lines[last_end].content_end..]);

    EllipsisOutcome::Matched(MatchSuccess {
        how: "ellipsis",
        similarity: 0.95,
        start_line: first_start + 1,
        end_line: last_end + 1,
        new_text: built,
        notes: Vec::new(),
    })
}

fn split_on_ellipsis<'a>(lines: &[&'a str]) -> Vec<Vec<&'a str>> {
    let mut parts: Vec<Vec<&'a str>> = vec![Vec::new()];
    for &l in lines {
        if l.trim() == "..." {
            parts.push(Vec::new());
        } else {
            parts.last_mut().unwrap().push(l);
        }
    }
    parts
}

#[allow(clippy::too_many_arguments)]
fn collect_chains(
    anchor_hits: &[Vec<(usize, usize, usize, i32)>],
    max_start: &[usize],
    depth: usize,
    min_start: usize,
    cur: &mut Vec<(usize, usize, usize, i32)>,
    out: &mut Vec<Vec<(usize, usize, usize, i32)>>,
    limit: usize,
    steps: &mut usize,
    max_steps: usize,
) {
    if out.len() >= limit || *steps >= max_steps {
        return;
    }
    *steps += 1;
    if depth == anchor_hits.len() {
        out.push(cur.clone());
        return;
    }
    if min_start > max_start[depth] {
        return;
    }
    let hits = &anchor_hits[depth];
    let first_idx = hits.partition_point(|h| h.0 < min_start);
    for &hit in &hits[first_idx..] {
        if hit.0 > max_start[depth] {
            break;
        }
        cur.push(hit);
        collect_chains(anchor_hits, max_start, depth + 1, hit.1 + 1, cur, out, limit, steps, max_steps);
        cur.pop();
        if out.len() >= limit || *steps >= max_steps {
            return;
        }
    }
}

/// Fast candidate generation + line/char alignment similarity for Step 6 and top-3 refusal hints.
fn find_fuzzy_candidates(rel_path: &str, fl: &FileLines<'_>, s_lines: &[&str]) -> Vec<Nearest> {
    let n = fl.lines.len();
    let m = s_lines.len();
    if n == 0 || m == 0 {
        return Vec::new();
    }

    let f_trim: Vec<&str> = fl.lines.iter().map(|l| l.content.trim()).collect();
    let s_trim: Vec<&str> = s_lines.iter().map(|l| l.trim()).collect();

    // Index only the lines and tokens present in `search` (O(N) single scan, zero per-line allocations).
    let mut search_line_offsets: HashMap<&str, Vec<usize>> = HashMap::new();
    let mut search_tok_offsets: HashMap<&str, Vec<usize>> = HashMap::new();
    for (j, &sl) in s_trim.iter().enumerate() {
        if sl.is_empty() {
            continue;
        }
        search_line_offsets.entry(sl).or_default().push(j);
        let mut seen: HashSet<&str> = HashSet::new();
        for tok in sl.split(|c: char| !c.is_alphanumeric() && c != '_') {
            if tok.len() >= 3 && seen.insert(tok) {
                search_tok_offsets.entry(tok).or_default().push(j);
            }
        }
    }

    let max_tok_freq = (n / 12).max(40);
    let mut line_hits: HashMap<&str, Vec<usize>> = HashMap::with_capacity(search_line_offsets.len());
    let mut tok_hits: HashMap<&str, Vec<usize>> = HashMap::with_capacity(search_tok_offsets.len());

    for (idx, &line) in f_trim.iter().enumerate() {
        if line.is_empty() {
            continue;
        }
        if search_line_offsets.contains_key(line) {
            let entry = line_hits.entry(line).or_default();
            if entry.len() <= max_tok_freq * 2 {
                entry.push(idx);
            }
        }
        if !search_tok_offsets.is_empty() {
            for tok in line.split(|c: char| !c.is_alphanumeric() && c != '_') {
                if tok.len() >= 3 && search_tok_offsets.contains_key(tok) {
                    let entry = tok_hits.entry(tok).or_default();
                    if entry.len() <= max_tok_freq && entry.last().copied() != Some(idx) {
                        entry.push(idx);
                    }
                }
            }
        }
    }

    let mut votes: HashMap<usize, u32> = HashMap::new();
    for (sl, positions) in line_hits {
        if positions.len() <= max_tok_freq * 2 {
            if let Some(offsets) = search_line_offsets.get(sl) {
                for &pos in &positions {
                    for &j in offsets {
                        let start = pos.saturating_sub(j);
                        *votes.entry(start).or_insert(0) += 6;
                    }
                }
            }
        }
    }
    for (tok, positions) in tok_hits {
        if positions.len() <= max_tok_freq {
            if let Some(offsets) = search_tok_offsets.get(tok) {
                for &pos in &positions {
                    for &j in offsets {
                        let start = pos.saturating_sub(j);
                        *votes.entry(start).or_insert(0) += 1;
                    }
                }
            }
        }
    }

    let mut candidate_starts: Vec<usize> = if votes.is_empty() {
        if n <= 200 {
            (0..n).collect()
        } else {
            Vec::new()
        }
    } else {
        let mut pairs: Vec<(usize, u32)> = votes.into_iter().collect();
        pairs.sort_unstable_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        pairs.into_iter().take(16).map(|(s, _)| s).collect()
    };

    // Expand each top start by +-1 to handle a missing/extra first line.
    let mut eval_starts: HashSet<usize> = HashSet::with_capacity(candidate_starts.len() * 3);
    for s in candidate_starts.drain(..) {
        eval_starts.insert(s);
        if s > 0 {
            eval_starts.insert(s - 1);
        }
        if s + 1 < n {
            eval_starts.insert(s + 1);
        }
    }

    let delta = if m <= 2 { 1 } else { (m / 8).clamp(1, 3) };
    let min_len = m.saturating_sub(delta).max(1);
    let max_len = (m + delta).min(n);

    let mut scored: Vec<(usize, usize, f64)> = Vec::new();
    for start in eval_starts {
        if start >= n {
            continue;
        }
        let max_l = max_len.min(n - start);
        let min_l = min_len.min(max_l);
        let mut best_for_start = (start, start + min_l - 1, 0.0f64);
        for len in min_l..=max_l {
            let sim = block_similarity(&s_trim, &f_trim[start..start + len]);
            if sim > best_for_start.2 {
                best_for_start = (start, start + len - 1, sim);
            }
        }
        if best_for_start.2 > 0.25 {
            scored.push(best_for_start);
        }
    }

    scored.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.0.cmp(&b.0)));

    // Keep top non-overlapping candidates (overlapping > 40% with an already picked window is merged).
    let mut picked: Vec<Nearest> = Vec::new();
    for (s, e, sim) in scored {
        let overlaps = picked.iter().any(|p| {
            let ps = p.start_line - 1;
            let pe = p.end_line - 1;
            let ov_start = s.max(ps);
            let ov_end = e.min(pe);
            if ov_start > ov_end {
                return false;
            }
            let ov = ov_end - ov_start + 1;
            let shorter = (e - s + 1).min(pe - ps + 1);
            ov * 10 >= shorter * 4
        });
        if overlaps {
            continue;
        }
        picked.push(Nearest { path: rel_path.to_string(), start_line: s + 1, end_line: e + 1, similarity: round4(sim), text: fl.span_text(s, e) });
        if picked.len() >= 5 {
            break;
        }
    }
    picked
}

/// Computes weighted line-alignment similarity in [0.0, 1.0].
fn block_similarity(a: &[&str], b: &[&str]) -> f64 {
    let m = a.len();
    let n = b.len();
    if m == 0 || n == 0 {
        return 0.0;
    }

    let total_weight: usize = a.iter().map(|s| s.len().max(1)).sum::<usize>() + b.iter().map(|s| s.len().max(1)).sum::<usize>();
    if total_weight == 0 {
        return 1.0;
    }

    // For very large blocks (> 120 lines), use fast multiset line overlap + positional bonus.
    if m * n > 14_400 {
        let mut counts: HashMap<&str, usize> = HashMap::new();
        for &l in b {
            *counts.entry(l).or_insert(0) += 1;
        }
        let mut matched = 0usize;
        for &l in a {
            if let Some(c) = counts.get_mut(l) {
                if *c > 0 {
                    *c -= 1;
                    matched += 2 * l.len().max(1);
                }
            }
        }
        return (matched as f64) / (total_weight as f64);
    }

    // DP line alignment where pairing line a[i] with b[j] scores line_similarity(a[i], b[j]) * (w_a + w_b).
    let stride = n + 1;
    let mut dp = vec![0.0f64; (m + 1) * stride];
    for i in 0..m {
        let wa = a[i].len().max(1) as f64;
        for j in 0..n {
            let wb = b[j].len().max(1) as f64;
            let pair_score = if a[i] == b[j] {
                wa + wb
            } else if i.abs_diff(j) <= 3 {
                line_similarity(a[i], b[j]) * (wa + wb)
            } else {
                0.0
            };
            let diag = dp[i * stride + j] + pair_score;
            let up = dp[i * stride + (j + 1)];
            let left = dp[(i + 1) * stride + j];
            dp[(i + 1) * stride + (j + 1)] = diag.max(up).max(left);
        }
    }

    (dp[m * stride + n] / (total_weight as f64)).clamp(0.0, 1.0)
}

/// Fast character-level similarity for a single pair of trimmed lines.
fn line_similarity(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    let total = ab.len() + bb.len();

    // Quick length-ratio bound.
    let min_l = ab.len().min(bb.len());
    let max_l = ab.len().max(bb.len());
    if min_l * 3 < max_l {
        return 0.0;
    }

    // Trim common prefix & suffix for speed.
    let mut p = 0usize;
    while p < min_l && ab[p] == bb[p] {
        p += 1;
    }
    let mut s = 0usize;
    while s < (min_l - p) && ab[ab.len() - 1 - s] == bb[bb.len() - 1 - s] {
        s += 1;
    }
    let am = &ab[p..ab.len() - s];
    let bm = &bb[p..bb.len() - s];

    let mid_lcs = if am.is_empty() || bm.is_empty() {
        0usize
    } else if am.len() * bm.len() <= 16_384 {
        let mut prev = vec![0u16; bm.len() + 1];
        let mut cur = vec![0u16; bm.len() + 1];
        for &ca in am {
            for (j, &cb) in bm.iter().enumerate() {
                cur[j + 1] = if ca == cb { prev[j] + 1 } else { prev[j + 1].max(cur[j]) };
            }
            std::mem::swap(&mut prev, &mut cur);
        }
        prev[bm.len()] as usize
    } else {
        // Fallback for very long lines: byte-histogram intersection.
        let mut cnt = [0usize; 256];
        for &x in am {
            cnt[x as usize] += 1;
        }
        let mut hit = 0usize;
        for &x in bm {
            if cnt[x as usize] > 0 {
                cnt[x as usize] -= 1;
                hit += 1;
            }
        }
        hit
    };

    let matched = p + s + mid_lcs;
    (2.0 * (matched as f64)) / (total as f64)
}

fn round4(v: f64) -> f64 {
    (v * 10000.0).round() / 10000.0
}
