//! Per-language lexer that strips comments and isolates string literals.
//!
//! Comments are discarded completely. String literals are emitted as `TokKind::Str`
//! (used only to read import/include paths) and never as `TokKind::Ident`, so neither
//! comments nor strings can ever produce definitions or symbol uses.

use crate::lang::Lang;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TokKind {
    Ident,
    Str,
    Number,
    Punct,
    Newline,
}

#[derive(Clone, Debug)]
pub struct Tok {
    pub kind: TokKind,
    pub text: String,
    pub line: u32,
}

pub fn lex(src: &str, lang: Lang) -> Vec<Tok> {
    let bytes = src.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;
    let mut line: u32 = 1;
    let mut out = Vec::with_capacity(len / 6);
    let mut line_start = true;
    let mut tpl_brace_depths: Vec<usize> = Vec::new();
    let mut pending_heredoc: Option<(String, bool)> = None;

    while i < len {
        let b = bytes[i];

        // Newlines
        if b == b'\n' {
            out.push(Tok {
                kind: TokKind::Newline,
                text: String::new(),
                line,
            });
            line += 1;
            i += 1;
            line_start = true;
            if let Some((delim, strip_tabs)) = pending_heredoc.take() {
                i = skip_shell_heredoc(bytes, i, &delim, strip_tabs, &mut line);
            }
            continue;
        }
        if b == b'\r' {
            i += 1;
            continue;
        }

        // Whitespace
        if b == b' ' || b == b'\t' || b == 0x0c {
            i += 1;
            continue;
        }

        // --- Language-specific comments ---
        match lang {
            Lang::Python | Lang::Ruby => {
                if lang == Lang::Ruby && line_start && bytes[i..].starts_with(b"=begin") {
                    let after = i + 6;
                    if after == len || bytes[after].is_ascii_whitespace() {
                        i = skip_ruby_block_comment(bytes, i, &mut line);
                        line_start = true;
                        continue;
                    }
                }
                if b == b'#' {
                    i = skip_to_eol(bytes, i);
                    continue;
                }
            }
            Lang::Shell => {
                if b == b'#' && !prev_is_dollar_or_brace(&out) {
                    i = skip_to_eol(bytes, i);
                    continue;
                }
            }
            Lang::Lua => {
                if b == b'-' && i + 1 < len && bytes[i + 1] == b'-' {
                    if i + 2 < len && bytes[i + 2] == b'[' {
                        if let Some((eqs, body_start)) = lua_long_bracket(bytes, i + 2) {
                            i = skip_lua_long(bytes, body_start, eqs, &mut line);
                            line_start = false;
                            continue;
                        }
                    }
                    i = skip_to_eol(bytes, i);
                    continue;
                }
            }
            Lang::JavaScript
            | Lang::TypeScript
            | Lang::Java
            | Lang::Kotlin
            | Lang::C
            | Lang::Cpp
            | Lang::Rust
            | Lang::Go => {
                if b == b'/' && i + 1 < len {
                    if bytes[i + 1] == b'/' {
                        i = skip_to_eol(bytes, i);
                        continue;
                    }
                    if bytes[i + 1] == b'*' {
                        let nested = matches!(lang, Lang::Rust | Lang::Kotlin);
                        i = skip_block_comment(bytes, i + 2, nested, &mut line);
                        line_start = false;
                        continue;
                    }
                }
            }
        }

        // --- Language-specific strings & regex literals ---

        // Python raw/f/b/u prefixed strings: r"...", f'...', rb"""..."""
        if lang == Lang::Python && is_py_str_prefix(bytes, i) {
            let (qpos, is_raw) = find_py_str_quote(bytes, i);
            let q = bytes[qpos];
            let start_line = line;
            let (s, next_i) = read_py_string(bytes, qpos, q, is_raw, &mut line);
            out.push(Tok {
                kind: TokKind::Str,
                text: s,
                line: start_line,
            });
            i = next_i;
            line_start = false;
            continue;
        }

        // Rust raw strings: r"...", r#"..."#, br#"..."#, b"..."
        if lang == Lang::Rust {
            if let Some((s, next_i)) = try_rust_string(bytes, i, &mut line) {
                out.push(Tok {
                    kind: TokKind::Str,
                    text: s,
                    line,
                });
                i = next_i;
                line_start = false;
                continue;
            }
            // Rust char literal vs lifetime ('a vs 'a' / '\n')
            if b == b'\'' {
                if let Some(next_i) = try_rust_char_literal(bytes, i) {
                    out.push(Tok {
                        kind: TokKind::Str,
                        text: String::new(),
                        line,
                    });
                    i = next_i;
                    line_start = false;
                    continue;
                }
                // Otherwise lifetime apostrophe: emit punct
                out.push(Tok {
                    kind: TokKind::Punct,
                    text: "'".to_string(),
                    line,
                });
                i += 1;
                line_start = false;
                continue;
            }
        }

        // C++ raw strings: R"delim(...)delim"
        if lang == Lang::Cpp && b == b'R' && i + 1 < len && bytes[i + 1] == b'"' {
            if let Some((s, next_i)) = try_cpp_raw_string(bytes, i + 2, &mut line) {
                out.push(Tok {
                    kind: TokKind::Str,
                    text: s,
                    line,
                });
                i = next_i;
                line_start = false;
                continue;
            }
        }

        // Lua long strings: [[...]] or [=[...]=]
        if lang == Lang::Lua && b == b'[' {
            if let Some((eqs, body_start)) = lua_long_bracket(bytes, i) {
                let start_line = line;
                let end_i = skip_lua_long(bytes, body_start, eqs, &mut line);
                out.push(Tok {
                    kind: TokKind::Str,
                    text: String::new(),
                    line: start_line,
                });
                i = end_i;
                line_start = false;
                continue;
            }
        }

        // Triple-quoted strings in Python, Java, Kotlin
        if matches!(lang, Lang::Python | Lang::Java | Lang::Kotlin)
            && b == b'"'
            && i + 2 < len
            && bytes[i + 1] == b'"'
            && bytes[i + 2] == b'"'
        {
            let start_line = line;
            let (s, next_i) = read_triple_quote(bytes, i + 3, b'"', false, &mut line);
            out.push(Tok {
                kind: TokKind::Str,
                text: s,
                line: start_line,
            });
            i = next_i;
            line_start = false;
            continue;
        }
        if lang == Lang::Python
            && b == b'\''
            && i + 2 < len
            && bytes[i + 1] == b'\''
            && bytes[i + 2] == b'\''
        {
            let start_line = line;
            let (s, next_i) = read_triple_quote(bytes, i + 3, b'\'', false, &mut line);
            out.push(Tok {
                kind: TokKind::Str,
                text: s,
                line: start_line,
            });
            i = next_i;
            line_start = false;
            continue;
        }

        // Go raw backtick strings
        if b == b'`' && lang == Lang::Go {
            let start_line = line;
            let (s, next_i) = read_backtick(bytes, i + 1, false, &mut line);
            out.push(Tok {
                kind: TokKind::Str,
                text: s,
                line: start_line,
            });
            i = next_i;
            line_start = false;
            continue;
        }

        // JS/TS template strings: text outside ${...} stays Str, expressions inside ${...} lex as code
        if b == b'`' && matches!(lang, Lang::JavaScript | Lang::TypeScript) {
            let start_line = line;
            let (s, next_i, opened_expr) = read_js_template_segment(bytes, i + 1, &mut line);
            out.push(Tok {
                kind: TokKind::Str,
                text: s,
                line: start_line,
            });
            if opened_expr {
                tpl_brace_depths.push(0);
            }
            i = next_i;
            line_start = false;
            continue;
        }

        // Track nested braces inside JS/TS template ${...} interpolations
        if !tpl_brace_depths.is_empty() && matches!(lang, Lang::JavaScript | Lang::TypeScript) {
            if b == b'{' {
                if let Some(d) = tpl_brace_depths.last_mut() {
                    *d += 1;
                }
            } else if b == b'}' {
                if let Some(d) = tpl_brace_depths.last_mut() {
                    if *d == 0 {
                        tpl_brace_depths.pop();
                        let start_line = line;
                        let (s, next_i, opened_expr) = read_js_template_segment(bytes, i + 1, &mut line);
                        out.push(Tok {
                            kind: TokKind::Str,
                            text: s,
                            line: start_line,
                        });
                        if opened_expr {
                            tpl_brace_depths.push(0);
                        }
                        i = next_i;
                        line_start = false;
                        continue;
                    } else {
                        *d -= 1;
                    }
                }
            }
        }

        // Shell heredocs: <<EOF, <<'EOF', <<"EOF", <<-EOF (not <<< here-string)
        if lang == Lang::Shell && b == b'<' && i + 1 < len && bytes[i + 1] == b'<' {
            if i + 2 < len && bytes[i + 2] == b'<' {
                // Here-string <<<: emit punct and continue
            } else if pending_heredoc.is_none() {
                if let Some((delim, strip_tabs, next_i)) = parse_shell_heredoc_header(bytes, i + 2) {
                    pending_heredoc = Some((delim, strip_tabs));
                    i = next_i;
                    line_start = false;
                    continue;
                }
            }
        }

        // Standard quoted strings: "..." or '...'
        if b == b'"' || b == b'\'' {
            let start_line = line;
            let escape = !(lang == Lang::Shell && b == b'\'');
            let (s, next_i) = read_quoted(bytes, i + 1, b, escape, &mut line);
            out.push(Tok {
                kind: TokKind::Str,
                text: s,
                line: start_line,
            });
            i = next_i;
            line_start = false;
            continue;
        }

        // JS/TS regex literal /.../flags when preceded by operator/keyword/start
        if b == b'/'
            && matches!(lang, Lang::JavaScript | Lang::TypeScript)
            && regex_can_follow(&out)
        {
            if let Some(next_i) = try_js_regex(bytes, i + 1) {
                out.push(Tok {
                    kind: TokKind::Str,
                    text: String::new(),
                    line,
                });
                i = next_i;
                line_start = false;
                continue;
            }
        }

        // Identifiers
        if is_ident_start(b) {
            let start = i;
            i += 1;
            while i < len && is_ident_cont(bytes[i]) {
                i += 1;
            }
            let text = String::from_utf8_lossy(&bytes[start..i]).into_owned();
            out.push(Tok {
                kind: TokKind::Ident,
                text,
                line,
            });
            line_start = false;
            continue;
        }

        // Numbers
        if b.is_ascii_digit() {
            let start = i;
            i += 1;
            while i < len && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'_' || bytes[i] == b'.') {
                i += 1;
            }
            out.push(Tok {
                kind: TokKind::Number,
                text: String::from_utf8_lossy(&bytes[start..i]).into_owned(),
                line,
            });
            line_start = false;
            continue;
        }

        // Multi-char punctuation useful to parsers
        if i + 1 < len {
            let pair = &bytes[i..i + 2];
            if matches!(
                pair,
                b"::" | b"=>" | b"->" | b":=" | b"==" | b"!=" | b"<=" | b">=" | b"&&" | b"||"
            ) {
                out.push(Tok {
                    kind: TokKind::Punct,
                    text: String::from_utf8_lossy(pair).into_owned(),
                    line,
                });
                i += 2;
                line_start = false;
                continue;
            }
        }

        // Single-char punctuation
        let ch = bytes[i] as char;
        out.push(Tok {
            kind: TokKind::Punct,
            text: ch.to_string(),
            line,
        });
        i += 1;
        line_start = false;
    }

    out
}

fn is_ident_start(b: u8) -> bool {
    b.is_ascii_alphabetic() || b == b'_' || b == b'$' || b >= 0x80
}

fn is_ident_cont(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'$' || b >= 0x80
}

fn skip_to_eol(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && bytes[i] != b'\n' {
        i += 1;
    }
    i
}

fn skip_block_comment(bytes: &[u8], mut i: usize, nested: bool, line: &mut u32) -> usize {
    let mut depth = 1usize;
    let len = bytes.len();
    while i < len && depth > 0 {
        if bytes[i] == b'\n' {
            *line += 1;
            i += 1;
        } else if nested && bytes[i] == b'/' && i + 1 < len && bytes[i + 1] == b'*' {
            depth += 1;
            i += 2;
        } else if bytes[i] == b'*' && i + 1 < len && bytes[i + 1] == b'/' {
            depth -= 1;
            i += 2;
        } else {
            i += 1;
        }
    }
    i
}

fn skip_ruby_block_comment(bytes: &[u8], mut i: usize, line: &mut u32) -> usize {
    let len = bytes.len();
    while i < len {
        let eol = skip_to_eol(bytes, i);
        let line_slice = &bytes[i..eol];
        if line_slice.starts_with(b"=end")
            && (line_slice.len() == 4 || line_slice[4].is_ascii_whitespace())
        {
            if eol < len {
                *line += 1;
                return eol + 1;
            }
            return eol;
        }
        if eol < len {
            *line += 1;
            i = eol + 1;
        } else {
            return eol;
        }
    }
    len
}

fn lua_long_bracket(bytes: &[u8], i: usize) -> Option<(usize, usize)> {
    if i >= bytes.len() || bytes[i] != b'[' {
        return None;
    }
    let mut j = i + 1;
    let mut eqs = 0usize;
    while j < bytes.len() && bytes[j] == b'=' {
        eqs += 1;
        j += 1;
    }
    if j < bytes.len() && bytes[j] == b'[' {
        Some((eqs, j + 1))
    } else {
        None
    }
}

fn skip_lua_long(bytes: &[u8], mut i: usize, eqs: usize, line: &mut u32) -> usize {
    let len = bytes.len();
    while i < len {
        if bytes[i] == b'\n' {
            *line += 1;
            i += 1;
            continue;
        }
        if bytes[i] == b']' {
            let mut j = i + 1;
            let mut count = 0;
            while j < len && bytes[j] == b'=' && count < eqs {
                count += 1;
                j += 1;
            }
            if count == eqs && j < len && bytes[j] == b']' {
                return j + 1;
            }
        }
        i += 1;
    }
    len
}

fn prev_is_dollar_or_brace(out: &[Tok]) -> bool {
    matches!(
        out.last().map(|t| t.text.as_str()),
        Some("$" | "{" | "!")
    )
}

fn is_py_str_prefix(bytes: &[u8], i: usize) -> bool {
    let len = bytes.len();
    let is_p = |b: u8| matches!(b, b'r' | b'R' | b'f' | b'F' | b'b' | b'B' | b'u' | b'U');
    if i + 1 < len && is_p(bytes[i]) && (bytes[i + 1] == b'"' || bytes[i + 1] == b'\'') {
        return true;
    }
    if i + 2 < len
        && is_p(bytes[i])
        && is_p(bytes[i + 1])
        && (bytes[i + 2] == b'"' || bytes[i + 2] == b'\'')
    {
        return true;
    }
    false
}

fn find_py_str_quote(bytes: &[u8], i: usize) -> (usize, bool) {
    let mut is_raw = matches!(bytes[i], b'r' | b'R');
    if bytes[i + 1] == b'"' || bytes[i + 1] == b'\'' {
        (i + 1, is_raw)
    } else {
        if matches!(bytes[i + 1], b'r' | b'R') {
            is_raw = true;
        }
        (i + 2, is_raw)
    }
}

fn read_py_string(
    bytes: &[u8],
    qpos: usize,
    q: u8,
    is_raw: bool,
    line: &mut u32,
) -> (String, usize) {
    if qpos + 2 < bytes.len() && bytes[qpos + 1] == q && bytes[qpos + 2] == q {
        read_triple_quote(bytes, qpos + 3, q, is_raw, line)
    } else {
        read_quoted(bytes, qpos + 1, q, !is_raw, line)
    }
}

fn read_triple_quote(
    bytes: &[u8],
    mut i: usize,
    q: u8,
    is_raw: bool,
    line: &mut u32,
) -> (String, usize) {
    let start = i;
    let len = bytes.len();
    while i < len {
        if bytes[i] == b'\n' {
            *line += 1;
            i += 1;
            continue;
        }
        if !is_raw && bytes[i] == b'\\' && i + 1 < len {
            if bytes[i + 1] == b'\n' {
                *line += 1;
            }
            i += 2;
            continue;
        }
        if bytes[i] == q && i + 2 < len && bytes[i + 1] == q && bytes[i + 2] == q {
            let s = String::from_utf8_lossy(&bytes[start..i]).into_owned();
            return (s, i + 3);
        }
        i += 1;
    }
    (String::from_utf8_lossy(&bytes[start..len]).into_owned(), len)
}

fn read_quoted(
    bytes: &[u8],
    mut i: usize,
    q: u8,
    escape: bool,
    line: &mut u32,
) -> (String, usize) {
    let start = i;
    let len = bytes.len();
    while i < len {
        let b = bytes[i];
        if b == b'\n' {
            *line += 1;
            // Single-line string terminated by newline
            return (String::from_utf8_lossy(&bytes[start..i]).into_owned(), i + 1);
        }
        if escape && b == b'\\' && i + 1 < len {
            if bytes[i + 1] == b'\n' {
                *line += 1;
            }
            i += 2;
            continue;
        }
        if b == q {
            let s = String::from_utf8_lossy(&bytes[start..i]).into_owned();
            return (s, i + 1);
        }
        i += 1;
    }
    (String::from_utf8_lossy(&bytes[start..len]).into_owned(), len)
}

fn read_backtick(bytes: &[u8], mut i: usize, escape: bool, line: &mut u32) -> (String, usize) {
    let start = i;
    let len = bytes.len();
    while i < len {
        let b = bytes[i];
        if b == b'\n' {
            *line += 1;
            i += 1;
            continue;
        }
        if escape && b == b'\\' && i + 1 < len {
            if bytes[i + 1] == b'\n' {
                *line += 1;
            }
            i += 2;
            continue;
        }
        if b == b'`' {
            let s = String::from_utf8_lossy(&bytes[start..i]).into_owned();
            return (s, i + 1);
        }
        i += 1;
    }
    (String::from_utf8_lossy(&bytes[start..len]).into_owned(), len)
}

fn try_rust_string(bytes: &[u8], i: usize, line: &mut u32) -> Option<(String, usize)> {
    let len = bytes.len();
    let mut j = i;
    if bytes[j] == b'b' {
        j += 1;
        if j >= len {
            return None;
        }
        if bytes[j] == b'"' {
            return Some(read_quoted(bytes, j + 1, b'"', true, line));
        }
    }
    if bytes[j] != b'r' {
        return None;
    }
    j += 1;
    let mut hashes = 0usize;
    while j < len && bytes[j] == b'#' {
        hashes += 1;
        j += 1;
    }
    if j >= len || bytes[j] != b'"' {
        return None;
    }
    j += 1;
    let start = j;
    while j < len {
        if bytes[j] == b'\n' {
            *line += 1;
            j += 1;
            continue;
        }
        if bytes[j] == b'"' {
            let mut k = j + 1;
            let mut count = 0;
            while k < len && bytes[k] == b'#' && count < hashes {
                count += 1;
                k += 1;
            }
            if count == hashes {
                return Some((String::from_utf8_lossy(&bytes[start..j]).into_owned(), k));
            }
        }
        j += 1;
    }
    Some((String::from_utf8_lossy(&bytes[start..len]).into_owned(), len))
}

fn try_rust_char_literal(bytes: &[u8], i: usize) -> Option<usize> {
    let len = bytes.len();
    if i + 2 >= len {
        return None;
    }
    if bytes[i + 1] == b'\\' {
        let mut j = i + 2;
        if j < len {
            j += 1;
        }
        while j < len && j < i + 12 && bytes[j] != b'\'' && bytes[j] != b'\n' {
            j += 1;
        }
        if j < len && bytes[j] == b'\'' {
            return Some(j + 1);
        }
        return None;
    }
    // Single char (possibly multi-byte UTF-8) followed immediately by '
    let rest = std::str::from_utf8(&bytes[i + 1..]).ok()?;
    let ch = rest.chars().next()?;
    if ch == '\n' || ch == '\'' {
        return None;
    }
    let after = i + 1 + ch.len_utf8();
    if after < len && bytes[after] == b'\'' {
        Some(after + 1)
    } else {
        None
    }
}

fn try_cpp_raw_string(bytes: &[u8], i: usize, line: &mut u32) -> Option<(String, usize)> {
    let len = bytes.len();
    let mut j = i;
    while j < len && bytes[j] != b'(' && bytes[j] != b'\n' && j - i <= 16 {
        j += 1;
    }
    if j >= len || bytes[j] != b'(' {
        return None;
    }
    let delim = &bytes[i..j];
    let body_start = j + 1;
    let mut k = body_start;
    while k < len {
        if bytes[k] == b'\n' {
            *line += 1;
            k += 1;
            continue;
        }
        if bytes[k] == b')' {
            let after_paren = k + 1;
            if after_paren + delim.len() < len
                && &bytes[after_paren..after_paren + delim.len()] == delim
                && bytes[after_paren + delim.len()] == b'"'
            {
                let s = String::from_utf8_lossy(&bytes[body_start..k]).into_owned();
                return Some((s, after_paren + delim.len() + 1));
            }
        }
        k += 1;
    }
    None
}

fn regex_can_follow(out: &[Tok]) -> bool {
    let Some(prev) = out.iter().rev().find(|t| t.kind != TokKind::Newline) else {
        return true;
    };
    match prev.kind {
        TokKind::Punct => matches!(
            prev.text.as_str(),
            "(" | "[" | "{" | "," | ";" | ":" | "=" | "!" | "?" | "&" | "|" | "&&" | "||" | "==" | "!=" | "=>"
        ),
        TokKind::Ident => matches!(
            prev.text.as_str(),
            "return" | "case" | "throw" | "in" | "of" | "typeof" | "void" | "delete" | "new"
        ),
        _ => false,
    }
}

fn try_js_regex(bytes: &[u8], mut i: usize) -> Option<usize> {
    let len = bytes.len();
    let mut in_class = false;
    while i < len {
        let b = bytes[i];
        if b == b'\n' || b == b'\r' {
            return None;
        }
        if b == b'\\' && i + 1 < len {
            i += 2;
            continue;
        }
        if b == b'[' {
            in_class = true;
            i += 1;
            continue;
        }
        if b == b']' && in_class {
            in_class = false;
            i += 1;
            continue;
        }
        if b == b'/' && !in_class {
            i += 1;
            while i < len && bytes[i].is_ascii_alphabetic() {
                i += 1;
            }
            return Some(i);
        }
        i += 1;
    }
    None
}

/// Reads one segment of a JS/TS template string up to an unescaped closing backtick or `${`.
/// Returns `(segment_text, next_byte_index, opened_interpolation)`.
fn read_js_template_segment(bytes: &[u8], mut i: usize, line: &mut u32) -> (String, usize, bool) {
    let start = i;
    let len = bytes.len();
    while i < len {
        let b = bytes[i];
        if b == b'\n' {
            *line += 1;
            i += 1;
            continue;
        }
        if b == b'\\' && i + 1 < len {
            if bytes[i + 1] == b'\n' {
                *line += 1;
            }
            i += 2;
            continue;
        }
        if b == b'$' && i + 1 < len && bytes[i + 1] == b'{' {
            let s = String::from_utf8_lossy(&bytes[start..i]).into_owned();
            return (s, i + 2, true);
        }
        if b == b'`' {
            let s = String::from_utf8_lossy(&bytes[start..i]).into_owned();
            return (s, i + 1, false);
        }
        i += 1;
    }
    (String::from_utf8_lossy(&bytes[start..len]).into_owned(), len, false)
}

/// Parses the delimiter after `<<` in a shell script (e.g. `<<EOF`, `<<'EOF'`, `<<"EOF"`, `<<-EOF`).
fn parse_shell_heredoc_header(bytes: &[u8], mut i: usize) -> Option<(String, bool, usize)> {
    let len = bytes.len();
    let strip_tabs = if i < len && bytes[i] == b'-' {
        i += 1;
        true
    } else {
        false
    };
    while i < len && (bytes[i] == b' ' || bytes[i] == b'\t') {
        i += 1;
    }
    if i >= len || bytes[i] == b'\n' || bytes[i] == b'\r' {
        return None;
    }
    let quote = if bytes[i] == b'\'' || bytes[i] == b'"' {
        let q = bytes[i];
        i += 1;
        Some(q)
    } else {
        None
    };
    let mut delim = String::new();
    while i < len {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == q {
                i += 1;
                break;
            }
            if b == b'\n' || b == b'\r' {
                return None;
            }
            delim.push(b as char);
            i += 1;
        } else {
            if b == b'\\' && i + 1 < len && bytes[i + 1] != b'\n' {
                delim.push(bytes[i + 1] as char);
                i += 2;
                continue;
            }
            if b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.') {
                delim.push(b as char);
                i += 1;
            } else {
                break;
            }
        }
    }
    if delim.is_empty() {
        None
    } else {
        Some((delim, strip_tabs, i))
    }
}

/// Skips shell heredoc body lines until a line matching `delim` is consumed.
fn skip_shell_heredoc(
    bytes: &[u8],
    mut i: usize,
    delim: &str,
    strip_tabs: bool,
    line: &mut u32,
) -> usize {
    let len = bytes.len();
    let delim_bytes = delim.as_bytes();
    while i < len {
        let line_start = i;
        while i < len && bytes[i] != b'\n' {
            i += 1;
        }
        let mut slice = &bytes[line_start..i];
        if let Some(&b'\r') = slice.last() {
            slice = &slice[..slice.len() - 1];
        }
        if strip_tabs {
            while let Some(&b'\t') = slice.first() {
                slice = &slice[1..];
            }
        }
        if i < len && bytes[i] == b'\n' {
            *line += 1;
            i += 1;
        }
        if slice == delim_bytes {
            return i;
        }
    }
    len
}
