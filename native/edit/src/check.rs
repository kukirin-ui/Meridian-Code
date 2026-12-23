//! Lexer-based bracket, string, and comment closure checker for all 12 scan languages.

use std::path::Path;

use scan::lang::Lang;

#[derive(Clone, Debug)]
pub struct CheckIssue {
    pub line: usize,
    pub col: usize,
    pub why: String,
}

#[derive(Clone, Debug)]
pub struct CheckResult {
    pub lang: &'static str,
    pub whole: bool,
    pub issues: Vec<CheckIssue>,
}

/// Checks whether brackets, strings, and comments are properly closed for `path`.
pub fn check_source(path: &Path, src: &str) -> CheckResult {
    let Some(lang) = Lang::from_path(path) else {
        return CheckResult {
            lang: "unknown",
            whole: true,
            issues: Vec::new(),
        };
    };
    let issues = check_lang(lang, src);
    CheckResult {
        lang: lang.as_str(),
        whole: issues.is_empty(),
        issues,
    }
}

#[derive(Clone, Copy)]
struct OpenBracket {
    ch: char,
    line: usize,
    col: usize,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum PrevToken {
    ExprStart, // operator, open bracket, keyword expecting expr, start of file
    ExprEnd,   // identifier, number, close bracket, string
}

fn check_lang(lang: Lang, src: &str) -> Vec<CheckIssue> {
    let b = src.as_bytes();
    let n = b.len();
    let mut i = 0usize;
    let mut line = 1usize;
    let mut col = 1usize;

    let mut brackets: Vec<OpenBracket> = Vec::new();
    let mut issues: Vec<CheckIssue> = Vec::new();
    // For JS/TS `...` and Kotlin "..." templates: tracks (bracket stack depth, closing quote) at each open `${`.
    let mut template_brace_depths: Vec<(usize, u8, usize)> = Vec::new();
    let mut prev_tok = PrevToken::ExprStart;
    // For shell: track bracket depth at each nested `case ... esac` so `pat)` arms at that depth are not flagged.
    let mut shell_case_depths: Vec<usize> = Vec::new();
    // For shell heredocs queued on the current line: (delimiter, strip_tabs).
    let mut pending_heredocs: Vec<(String, bool)> = Vec::new();

    let advance_one = |idx: &mut usize, ln: &mut usize, cl: &mut usize| {
        if b[*idx] == b'\n' {
            *ln += 1;
            *cl = 1;
        } else {
            *cl += 1;
        }
        *idx += 1;
    };

    while i < n {
        let c = b[i];

        // Handle newline + any pending shell heredocs.
        if c == b'\n' {
            advance_one(&mut i, &mut line, &mut col);
            if lang == Lang::Shell && !pending_heredocs.is_empty() {
                let docs = std::mem::take(&mut pending_heredocs);
                for (delim, strip_tabs) in docs {
                    let mut closed = false;
                    let start_ln = line;
                    while i < n {
                        let line_start = i;
                        while i < n && b[i] != b'\n' {
                            i += 1;
                        }
                        let raw_line = &src[line_start..i];
                        let trimmed_cr = raw_line.strip_suffix('\r').unwrap_or(raw_line);
                        let candidate = if strip_tabs {
                            trimmed_cr.trim_start_matches('\t')
                        } else {
                            trimmed_cr
                        };
                        if i < n && b[i] == b'\n' {
                            i += 1;
                            line += 1;
                            col = 1;
                        }
                        if candidate == delim {
                            closed = true;
                            break;
                        }
                    }
                    if !closed {
                        issues.push(CheckIssue {
                            line: start_ln,
                            col: 1,
                            why: format!("unclosed heredoc '{delim}'"),
                        });
                    }
                }
            }
            continue;
        }

        // Skip spaces/tabs/CR.
        if c == b' ' || c == b'\t' || c == b'\r' {
            advance_one(&mut i, &mut line, &mut col);
            continue;
        }

        // Ruby =begin ... =end block comment at column 1.
        if lang == Lang::Ruby
            && col == 1
            && src[i..].starts_with("=begin")
            && (i + 6 == n || b[i + 6].is_ascii_whitespace())
        {
            let start_ln = line;
            let start_cl = col;
            let mut closed = false;
            while i < n {
                if col == 1
                    && src[i..].starts_with("=end")
                    && (i + 4 == n || b[i + 4].is_ascii_whitespace())
                {
                    while i < n && b[i] != b'\n' {
                        advance_one(&mut i, &mut line, &mut col);
                    }
                    closed = true;
                    break;
                }
                advance_one(&mut i, &mut line, &mut col);
            }
            if !closed {
                issues.push(CheckIssue {
                    line: start_ln,
                    col: start_cl,
                    why: "unclosed =begin block comment".to_string(),
                });
            }
            continue;
        }

        // Line comments: //
        if matches!(
            lang,
            Lang::JavaScript
                | Lang::TypeScript
                | Lang::Java
                | Lang::Kotlin
                | Lang::C
                | Lang::Cpp
                | Lang::Rust
                | Lang::Go
        ) && c == b'/'
            && i + 1 < n
            && b[i + 1] == b'/'
        {
            while i < n && b[i] != b'\n' {
                advance_one(&mut i, &mut line, &mut col);
            }
            continue;
        }

        // Block comments: /* ... */ (nested in Rust & Kotlin)
        if matches!(
            lang,
            Lang::JavaScript
                | Lang::TypeScript
                | Lang::Java
                | Lang::Kotlin
                | Lang::C
                | Lang::Cpp
                | Lang::Rust
                | Lang::Go
        ) && c == b'/'
            && i + 1 < n
            && b[i + 1] == b'*'
        {
            let start_ln = line;
            let start_cl = col;
            let nested = matches!(lang, Lang::Rust | Lang::Kotlin);
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            let mut depth = 1usize;
            while i < n && depth > 0 {
                if nested && b[i] == b'/' && i + 1 < n && b[i + 1] == b'*' {
                    depth += 1;
                    advance_one(&mut i, &mut line, &mut col);
                    advance_one(&mut i, &mut line, &mut col);
                } else if b[i] == b'*' && i + 1 < n && b[i + 1] == b'/' {
                    depth -= 1;
                    advance_one(&mut i, &mut line, &mut col);
                    advance_one(&mut i, &mut line, &mut col);
                } else {
                    advance_one(&mut i, &mut line, &mut col);
                }
            }
            if depth > 0 {
                issues.push(CheckIssue {
                    line: start_ln,
                    col: start_cl,
                    why: "unclosed block comment /*".to_string(),
                });
            }
            continue;
        }

        // Hash line comments: Python, Ruby, Shell.
        if matches!(lang, Lang::Python | Lang::Ruby | Lang::Shell) && c == b'#' {
            let is_comment = if lang == Lang::Shell {
                i == 0
                    || matches!(
                        b[i - 1],
                        b' ' | b'\t' | b'\n' | b'\r' | b';' | b'|' | b'&' | b'(' | b')'
                    )
            } else {
                true
            };
            if is_comment {
                while i < n && b[i] != b'\n' {
                    advance_one(&mut i, &mut line, &mut col);
                }
                continue;
            }
        }

        // Lua comments: --[[...]] or --
        if lang == Lang::Lua && c == b'-' && i + 1 < n && b[i + 1] == b'-' {
            let start_ln = line;
            let start_cl = col;
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            if let Some(eqs) = lua_long_bracket_open(b, i) {
                for _ in 0..(eqs + 2) {
                    advance_one(&mut i, &mut line, &mut col);
                }
                if !skip_lua_long_bracket(b, &mut i, &mut line, &mut col, eqs) {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed Lua block comment".to_string(),
                    });
                }
            } else {
                while i < n && b[i] != b'\n' {
                    advance_one(&mut i, &mut line, &mut col);
                }
            }
            continue;
        }

        // Lua long string: [=[...]=]
        if lang == Lang::Lua && c == b'[' {
            if let Some(eqs) = lua_long_bracket_open(b, i) {
                let start_ln = line;
                let start_cl = col;
                for _ in 0..(eqs + 2) {
                    advance_one(&mut i, &mut line, &mut col);
                }
                if !skip_lua_long_bracket(b, &mut i, &mut line, &mut col, eqs) {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed Lua long string".to_string(),
                    });
                }
                prev_tok = PrevToken::ExprEnd;
                continue;
            }
        }

        // Shell heredoc detection: <<[-] ['"]?DELIM['"]?
        if lang == Lang::Shell && c == b'<' && i + 1 < n && b[i + 1] == b'<' {
            // Skip <<< (here-string)
            if i + 2 < n && b[i + 2] == b'<' {
                advance_one(&mut i, &mut line, &mut col);
                advance_one(&mut i, &mut line, &mut col);
                advance_one(&mut i, &mut line, &mut col);
                continue;
            }
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            let mut strip_tabs = false;
            if i < n && b[i] == b'-' {
                strip_tabs = true;
                advance_one(&mut i, &mut line, &mut col);
            }
            while i < n && (b[i] == b' ' || b[i] == b'\t') {
                advance_one(&mut i, &mut line, &mut col);
            }
            let quote = if i < n && (b[i] == b'\'' || b[i] == b'"') {
                let q = b[i];
                advance_one(&mut i, &mut line, &mut col);
                Some(q)
            } else {
                None
            };
            let mut delim = String::new();
            while i < n {
                let ch = b[i];
                if let Some(q) = quote {
                    if ch == q {
                        advance_one(&mut i, &mut line, &mut col);
                        break;
                    }
                    if ch == b'\n' {
                        break;
                    }
                    delim.push(ch as char);
                    advance_one(&mut i, &mut line, &mut col);
                } else {
                    if ch == b'\\' && i + 1 < n && b[i + 1] != b'\n' {
                        advance_one(&mut i, &mut line, &mut col);
                        delim.push(b[i] as char);
                        advance_one(&mut i, &mut line, &mut col);
                    } else if ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-' || ch == b'.' {
                        delim.push(ch as char);
                        advance_one(&mut i, &mut line, &mut col);
                    } else {
                        break;
                    }
                }
            }
            if !delim.is_empty() {
                pending_heredocs.push((delim, strip_tabs));
            }
            continue;
        }

        // Shell ANSI-C string $'...'
        if lang == Lang::Shell && c == b'$' && i + 1 < n && b[i + 1] == b'\'' {
            let start_ln = line;
            let start_cl = col;
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            if !skip_escaped_string(b, &mut i, &mut line, &mut col, b'\'', true) {
                issues.push(CheckIssue {
                    line: start_ln,
                    col: start_cl,
                    why: "unclosed $'...' string".to_string(),
                });
            }
            prev_tok = PrevToken::ExprEnd;
            continue;
        }

        // Rust raw string: r#"..."#, br#"..."#, or cr#"..."#
        if lang == Lang::Rust
            && (c == b'r' || ((c == b'b' || c == b'c') && i + 1 < n && b[i + 1] == b'r'))
        {
            let start = if c == b'b' || c == b'c' { i + 2 } else { i + 1 };
            let mut j = start;
            while j < n && b[j] == b'#' {
                j += 1;
            }
            if j < n && b[j] == b'"' {
                let hashes = j - start;
                let start_ln = line;
                let start_cl = col;
                while i <= j {
                    advance_one(&mut i, &mut line, &mut col);
                }
                let mut closed = false;
                while i < n {
                    if b[i] == b'"' {
                        let mut k = i + 1;
                        let mut matched = 0usize;
                        while k < n && matched < hashes && b[k] == b'#' {
                            k += 1;
                            matched += 1;
                        }
                        if matched == hashes {
                            for _ in 0..=(hashes) {
                                advance_one(&mut i, &mut line, &mut col);
                            }
                            closed = true;
                            break;
                        }
                    }
                    advance_one(&mut i, &mut line, &mut col);
                }
                if !closed {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed Rust raw string".to_string(),
                    });
                }
                prev_tok = PrevToken::ExprEnd;
                continue;
            }
        }

        // C++ raw string: R"delim(...)delim"
        if lang == Lang::Cpp && c == b'R' && i + 1 < n && b[i + 1] == b'"' {
            let mut j = i + 2;
            while j < n && b[j] != b'(' && b[j] != b'\n' && j - (i + 2) <= 16 {
                j += 1;
            }
            if j < n && b[j] == b'(' {
                let delim = src[i + 2..j].to_string();
                let end_seq = format!("){delim}\"");
                let start_ln = line;
                let start_cl = col;
                while i <= j {
                    advance_one(&mut i, &mut line, &mut col);
                }
                let mut closed = false;
                while i < n {
                    if src[i..].starts_with(&end_seq) {
                        for _ in 0..end_seq.len() {
                            advance_one(&mut i, &mut line, &mut col);
                        }
                        closed = true;
                        break;
                    }
                    advance_one(&mut i, &mut line, &mut col);
                }
                if !closed {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed C++ raw string".to_string(),
                    });
                }
                prev_tok = PrevToken::ExprEnd;
                continue;
            }
        }

        // Triple-quoted strings: """ or '''
        if matches!(lang, Lang::Python | Lang::Java | Lang::Kotlin)
            && (c == b'"' || (lang == Lang::Python && c == b'\''))
            && i + 2 < n
            && b[i + 1] == c
            && b[i + 2] == c
        {
            let start_ln = line;
            let start_cl = col;
            let quote = c;
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            let mut closed = false;
            while i < n {
                if b[i] == b'\\' && lang != Lang::Kotlin && i + 1 < n {
                    advance_one(&mut i, &mut line, &mut col);
                    advance_one(&mut i, &mut line, &mut col);
                    continue;
                }
                if b[i] == quote && i + 2 < n && b[i + 1] == quote && b[i + 2] == quote {
                    if lang == Lang::Kotlin && i + 3 < n && b[i + 3] == b'"' {
                        advance_one(&mut i, &mut line, &mut col);
                        continue;
                    }
                    advance_one(&mut i, &mut line, &mut col);
                    advance_one(&mut i, &mut line, &mut col);
                    advance_one(&mut i, &mut line, &mut col);
                    closed = true;
                    break;
                }
                advance_one(&mut i, &mut line, &mut col);
            }
            if !closed {
                issues.push(CheckIssue {
                    line: start_ln,
                    col: start_cl,
                    why: "unclosed triple-quoted string".to_string(),
                });
            }
            prev_tok = PrevToken::ExprEnd;
            continue;
        }

        // Backtick strings: JS/TS template strings or Go raw strings.
        if c == b'`' && matches!(lang, Lang::JavaScript | Lang::TypeScript | Lang::Go) {
            let start_ln = line;
            let start_cl = col;
            advance_one(&mut i, &mut line, &mut col);
            if lang == Lang::Go {
                let mut closed = false;
                while i < n {
                    if b[i] == b'`' {
                        advance_one(&mut i, &mut line, &mut col);
                        closed = true;
                        break;
                    }
                    advance_one(&mut i, &mut line, &mut col);
                }
                if !closed {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed backtick raw string".to_string(),
                    });
                }
            } else {
                // JS/TS template string with ${ ... } interpolation.
                let res = scan_template_body(
                    b,
                    &mut i,
                    &mut line,
                    &mut col,
                    b'`',
                    true,
                    1,
                    &mut brackets,
                    &mut template_brace_depths,
                );
                if !res {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed template string `".to_string(),
                    });
                }
            }
            prev_tok = PrevToken::ExprEnd;
            continue;
        }

        // Double-quoted strings (Rust allows multi-line; Kotlin supports ${...} and $$"..." interpolation).
        if c == b'"' {
            let start_ln = line;
            let start_cl = col;
            let kotlin_dollars = if lang == Lang::Kotlin {
                let mut k = i;
                while k > 0 && b[k - 1] == b'$' {
                    k -= 1;
                }
                (i - k).max(1)
            } else {
                1
            };
            advance_one(&mut i, &mut line, &mut col);
            let closed = if lang == Lang::Kotlin {
                scan_template_body(
                    b,
                    &mut i,
                    &mut line,
                    &mut col,
                    b'"',
                    false,
                    kotlin_dollars,
                    &mut brackets,
                    &mut template_brace_depths,
                )
            } else {
                let multiline_ok = matches!(lang, Lang::Shell | Lang::Ruby | Lang::Rust);
                skip_escaped_string(b, &mut i, &mut line, &mut col, b'"', multiline_ok)
            };
            if !closed {
                issues.push(CheckIssue {
                    line: start_ln,
                    col: start_cl,
                    why: "unclosed double-quoted string".to_string(),
                });
            }
            prev_tok = PrevToken::ExprEnd;
            continue;
        }

        // Single-quoted strings / char literals.
        if c == b'\'' {
            if lang == Lang::Rust {
                // Distinguish Rust char literal from lifetime ('a, 'static, '_).
                if let Some(end_idx) = rust_char_literal_end(src, i) {
                    while i < end_idx {
                        advance_one(&mut i, &mut line, &mut col);
                    }
                    prev_tok = PrevToken::ExprEnd;
                    continue;
                }
                // Lifetime token: advance past '''.
                advance_one(&mut i, &mut line, &mut col);
                continue;
            }
            let start_ln = line;
            let start_cl = col;
            advance_one(&mut i, &mut line, &mut col);
            if lang == Lang::Shell {
                // Shell single-quoted strings have no backslash escapes and can span lines.
                let mut closed = false;
                while i < n {
                    if b[i] == b'\'' {
                        advance_one(&mut i, &mut line, &mut col);
                        closed = true;
                        break;
                    }
                    advance_one(&mut i, &mut line, &mut col);
                }
                if !closed {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed single-quoted string".to_string(),
                    });
                }
            } else {
                let multiline_ok = matches!(lang, Lang::Ruby);
                if !skip_escaped_string(b, &mut i, &mut line, &mut col, b'\'', multiline_ok) {
                    issues.push(CheckIssue {
                        line: start_ln,
                        col: start_cl,
                        why: "unclosed single-quoted string".to_string(),
                    });
                }
            }
            prev_tok = PrevToken::ExprEnd;
            continue;
        }

        // JS/TS regex literal heuristic: /pattern/flags when previous token expects an expression.
        if matches!(lang, Lang::JavaScript | Lang::TypeScript)
            && c == b'/'
            && prev_tok == PrevToken::ExprStart
            && i + 1 < n
            && b[i + 1] != b'/'
            && b[i + 1] != b'*'
        {
            if let Some(end_idx) = scan_js_regex(b, i) {
                while i < end_idx {
                    advance_one(&mut i, &mut line, &mut col);
                }
                prev_tok = PrevToken::ExprEnd;
                continue;
            }
        }

        // Shell escaped character outside quotes (e.g. \( or \").
        if lang == Lang::Shell && c == b'\\' && i + 1 < n {
            advance_one(&mut i, &mut line, &mut col);
            advance_one(&mut i, &mut line, &mut col);
            continue;
        }

        // Brackets: (, [, {, ), ], }
        match c {
            b'(' | b'[' | b'{' => {
                brackets.push(OpenBracket {
                    ch: c as char,
                    line,
                    col,
                });
                advance_one(&mut i, &mut line, &mut col);
                prev_tok = PrevToken::ExprStart;
                continue;
            }
            b')' | b']' | b'}' => {
                let close = c as char;
                let close_ln = line;
                let close_cl = col;
                advance_one(&mut i, &mut line, &mut col);

                // Resume JS/TS or Kotlin template string when closing the `{` of `${ ... }`.
                if close == '}'
                    && matches!(lang, Lang::JavaScript | Lang::TypeScript | Lang::Kotlin)
                    && template_brace_depths
                        .last()
                        .is_some_and(|&(d, _, _)| d == brackets.len())
                {
                    brackets.pop();
                    let (_, quote, dollar_count) = template_brace_depths.pop().unwrap();
                    let multiline_ok = quote == b'`';
                    if !scan_template_body(
                        b,
                        &mut i,
                        &mut line,
                        &mut col,
                        quote,
                        multiline_ok,
                        dollar_count,
                        &mut brackets,
                        &mut template_brace_depths,
                    ) {
                        issues.push(CheckIssue {
                            line: close_ln,
                            col: close_cl,
                            why: if quote == b'`' {
                                "unclosed template string `".to_string()
                            } else {
                                "unclosed double-quoted string".to_string()
                            },
                        });
                    }
                    prev_tok = PrevToken::ExprEnd;
                    continue;
                }

                // In shell, `pat)` at the enclosing `case ... esac` bracket depth is a pattern terminator.
                if lang == Lang::Shell
                    && close == ')'
                    && shell_case_depths
                        .last()
                        .is_some_and(|&d| d == brackets.len())
                {
                    prev_tok = PrevToken::ExprStart;
                    continue;
                }

                let expected_open = match close {
                    ')' => '(',
                    ']' => '[',
                    '}' => '{',
                    _ => unreachable!(),
                };
                match brackets.pop() {
                    Some(open) if open.ch == expected_open => {}
                    Some(open) => {
                        issues.push(CheckIssue {
                            line: close_ln,
                            col: close_cl,
                            why: format!(
                                "mismatched closing '{close}' for '{}' opened at line {}",
                                open.ch, open.line
                            ),
                        });
                    }
                    None => {
                        issues.push(CheckIssue {
                            line: close_ln,
                            col: close_cl,
                            why: format!("unexpected closing '{close}'"),
                        });
                    }
                }
                prev_tok = PrevToken::ExprEnd;
                continue;
            }
            _ => {}
        }

        // Identifiers / keywords (used for JS regex heuristic & shell case/esac tracking).
        if c.is_ascii_alphabetic() || c == b'_' || c == b'$' {
            let start = i;
            while i < n && (b[i].is_ascii_alphanumeric() || b[i] == b'_' || b[i] == b'$') {
                advance_one(&mut i, &mut line, &mut col);
            }
            let word = &src[start..i];
            if lang == Lang::Shell {
                let is_cmd_word = start == 0
                    || !matches!(b[start - 1], b'-' | b'/' | b'.' | b'$' | b'=');
                if is_cmd_word && word == "case" {
                    shell_case_depths.push(brackets.len());
                } else if is_cmd_word && word == "esac" {
                    shell_case_depths.pop();
                }
            }
            prev_tok = if matches!(
                word,
                "return"
                    | "typeof"
                    | "void"
                    | "delete"
                    | "in"
                    | "of"
                    | "instanceof"
                    | "new"
                    | "case"
                    | "throw"
                    | "yield"
                    | "await"
                    | "else"
                    | "do"
            ) {
                PrevToken::ExprStart
            } else {
                PrevToken::ExprEnd
            };
            continue;
        }

        // Numbers.
        if c.is_ascii_digit() {
            while i < n && (b[i].is_ascii_alphanumeric() || b[i] == b'_' || b[i] == b'.') {
                advance_one(&mut i, &mut line, &mut col);
            }
            prev_tok = PrevToken::ExprEnd;
            continue;
        }

        // Punctuation / operators.
        prev_tok = PrevToken::ExprStart;
        advance_one(&mut i, &mut line, &mut col);
    }

    for open in brackets {
        issues.push(CheckIssue {
            line: open.line,
            col: open.col,
            why: format!("unclosed '{}'", open.ch),
        });
    }

    issues
}

fn skip_escaped_string(
    b: &[u8],
    i: &mut usize,
    line: &mut usize,
    col: &mut usize,
    quote: u8,
    multiline_ok: bool,
) -> bool {
    let n = b.len();
    while *i < n {
        let ch = b[*i];
        if ch == b'\\' {
            if *i + 1 < n {
                if b[*i + 1] == b'\n' {
                    *line += 1;
                    *col = 1;
                } else {
                    *col += 2;
                }
                *i += 2;
                continue;
            }
            *i += 1;
            *col += 1;
            return false;
        }
        if ch == quote {
            *i += 1;
            *col += 1;
            return true;
        }
        if ch == b'\n' {
            if !multiline_ok {
                return false;
            }
            *line += 1;
            *col = 1;
            *i += 1;
            continue;
        }
        *i += 1;
        *col += 1;
    }
    false
}

/// Scans the body of an interpolated string (JS/TS `...` or Kotlin "...") starting after the
/// opening quote or after resuming from `}`. Returns true if closed by `quote` or paused at `${`.
#[allow(clippy::too_many_arguments)]
fn scan_template_body(
    b: &[u8],
    i: &mut usize,
    line: &mut usize,
    col: &mut usize,
    quote: u8,
    multiline_ok: bool,
    dollar_count: usize,
    brackets: &mut Vec<OpenBracket>,
    template_brace_depths: &mut Vec<(usize, u8, usize)>,
) -> bool {
    let n = b.len();
    while *i < n {
        let ch = b[*i];
        if ch == b'\\' {
            if *i + 1 < n {
                if b[*i + 1] == b'\n' {
                    *line += 1;
                    *col = 1;
                } else {
                    *col += 2;
                }
                *i += 2;
                continue;
            }
            *i += 1;
            return false;
        }
        if ch == quote {
            *i += 1;
            *col += 1;
            return true;
        }
        if ch == b'$' && *i + dollar_count < n && b[*i + dollar_count] == b'{' {
            let all_dollars = (0..dollar_count).all(|k| b[*i + k] == b'$');
            if all_dollars {
                let open_ln = *line;
                let open_cl = *col + dollar_count;
                *i += dollar_count + 1;
                *col += dollar_count + 1;
                brackets.push(OpenBracket {
                    ch: '{',
                    line: open_ln,
                    col: open_cl,
                });
                template_brace_depths.push((brackets.len(), quote, dollar_count));
                return true;
            }
        }
        if ch == b'\n' {
            if !multiline_ok {
                return false;
            }
            *line += 1;
            *col = 1;
        } else {
            *col += 1;
        }
        *i += 1;
    }
    false
}

fn scan_js_regex(b: &[u8], start: usize) -> Option<usize> {
    let n = b.len();
    let mut j = start + 1;
    let mut in_class = false;
    while j < n {
        let ch = b[j];
        if ch == b'\n' || ch == b'\r' {
            return None;
        }
        if ch == b'\\' {
            j += 2;
            continue;
        }
        if ch == b'[' {
            in_class = true;
        } else if ch == b']' {
            in_class = false;
        } else if ch == b'/' && !in_class {
            j += 1;
            while j < n && b[j].is_ascii_alphabetic() {
                j += 1;
            }
            return Some(j);
        }
        j += 1;
    }
    None
}

fn rust_char_literal_end(src: &str, start: usize) -> Option<usize> {
    let rest = &src[start + 1..];
    let mut chars = rest.char_indices();
    let (_, first) = chars.next()?;
    if first == '\\' {
        // Escaped char literal: '\n', '\x7f', '\u{1234}'
        for (off, ch) in chars {
            if ch == '\'' {
                return Some(start + 1 + off + 1);
            }
            if ch == '\n' || off > 12 {
                return None;
            }
        }
        None
    } else if first == '\'' || first == '\n' {
        None
    } else {
        let (off, second) = chars.next()?;
        if second == '\'' {
            Some(start + 1 + off + 1)
        } else {
            None
        }
    }
}

fn lua_long_bracket_open(b: &[u8], start: usize) -> Option<usize> {
    if start >= b.len() || b[start] != b'[' {
        return None;
    }
    let mut j = start + 1;
    while j < b.len() && b[j] == b'=' {
        j += 1;
    }
    if j < b.len() && b[j] == b'[' {
        Some(j - (start + 1))
    } else {
        None
    }
}

fn skip_lua_long_bracket(
    b: &[u8],
    i: &mut usize,
    line: &mut usize,
    col: &mut usize,
    eqs: usize,
) -> bool {
    let n = b.len();
    while *i < n {
        if b[*i] == b']' {
            let mut k = *i + 1;
            let mut count = 0usize;
            while k < n && count < eqs && b[k] == b'=' {
                k += 1;
                count += 1;
            }
            if count == eqs && k < n && b[k] == b']' {
                *i = k + 1;
                *col += eqs + 2;
                return true;
            }
        }
        if b[*i] == b'\n' {
            *line += 1;
            *col = 1;
        } else {
            *col += 1;
        }
        *i += 1;
    }
    false
}
