//! Per-language definition, import, and identifier-use extraction from token streams.

use std::collections::{BTreeMap, HashSet};

use crate::lang::Lang;
use crate::lexer::{lex, Tok, TokKind};

#[derive(Clone, Debug)]
pub struct Def {
    pub name: String,
    pub kind: String,
    pub line: u32,
    pub sig: String,
    pub sure: bool,
    /// Who can see it by this name: its own file only, a file that imports this one, or any file.
    pub reach: Reach,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Reach {
    File = 0,
    Import = 1,
    All = 2,
}

#[derive(Clone, Debug, Default)]
pub struct ParsedFile {
    pub defs: Vec<Def>,
    pub imports: Vec<String>,
    pub uses: BTreeMap<String, Vec<u32>>,
    /// JavaScript names that are only a member (`x.name`), a key, a parameter or a local variable here: they
    /// do not speak of another file's `name`.
    pub own: HashSet<String>,
}

pub fn parse_source(src: &str, lang: Lang) -> ParsedFile {
    let toks = lex(src, lang);
    let raw_lines: Vec<&str> = src.lines().collect();
    let mut out = ParsedFile::default();

    match lang {
        Lang::Python => parse_python(&toks, &raw_lines, &mut out),
        Lang::JavaScript | Lang::TypeScript => parse_js_ts(&toks, &raw_lines, &mut out),
        Lang::Java => parse_java(&toks, &raw_lines, &mut out),
        Lang::Kotlin => parse_kotlin(&toks, &raw_lines, &mut out),
        Lang::C | Lang::Cpp => parse_c_cpp(&toks, &raw_lines, &mut out),
        Lang::Rust => parse_rust(&toks, &raw_lines, &mut out),
        Lang::Go => parse_go(&toks, &raw_lines, &mut out),
        Lang::Shell => parse_shell(&toks, &raw_lines, &mut out),
        Lang::Lua => parse_lua(&toks, &raw_lines, &mut out),
        Lang::Ruby => parse_ruby(&toks, &raw_lines, &mut out),
    }

    // Deduplicate imports while preserving order
    let mut seen_imp = HashSet::new();
    out.imports.retain(|s| !s.is_empty() && seen_imp.insert(s.clone()));

    if matches!(lang, Lang::JavaScript | Lang::TypeScript) {
        out.own = js_own_names(&toks);
    }

    // Collect identifier uses (excluding keywords and 1-char noise)
    let keywords = lang_keywords(lang);
    for tok in &toks {
        if tok.kind != TokKind::Ident {
            continue;
        }
        if tok.text.len() < 2 || keywords.contains(&tok.text.as_str()) {
            continue;
        }
        let lines = out.uses.entry(tok.text.clone()).or_default();
        if lines.last().copied() != Some(tok.line) {
            lines.push(tok.line);
        }
    }

    out
}

fn line_sig(raw_lines: &[&str], line: u32) -> String {
    let idx = line.saturating_sub(1) as usize;
    let s = raw_lines.get(idx).copied().unwrap_or("").trim();
    if s.len() <= 120 {
        s.to_string()
    } else {
        let mut end = 120;
        while end > 0 && !s.is_char_boundary(end) {
            end -= 1;
        }
        format!("{}...", &s[..end])
    }
}

fn push_def(out: &mut ParsedFile, raw_lines: &[&str], name: &str, kind: &str, line: u32, sure: bool) {
    push_def_reach(out, raw_lines, name, kind, line, sure, Reach::All);
}

fn push_def_reach(
    out: &mut ParsedFile,
    raw_lines: &[&str],
    name: &str,
    kind: &str,
    line: u32,
    sure: bool,
    reach: Reach,
) {
    if name.is_empty() {
        return;
    }
    if out.defs.iter().any(|d| d.name == name && d.line == line) {
        return;
    }
    out.defs.push(Def {
        name: name.to_string(),
        kind: kind.to_string(),
        line,
        sig: line_sig(raw_lines, line),
        sure,
        reach,
    });
}

/// Groups tokens by line, omitting Newline tokens.
fn group_lines(toks: &[Tok]) -> Vec<&[Tok]> {
    let mut lines = Vec::new();
    let mut start = 0usize;
    for (i, t) in toks.iter().enumerate() {
        if t.kind == TokKind::Newline {
            if i > start {
                lines.push(&toks[start..i]);
            }
            start = i + 1;
        }
    }
    if start < toks.len() {
        lines.push(&toks[start..]);
    }
    lines
}

fn next_non_nl(toks: &[Tok], mut i: usize) -> Option<usize> {
    while i < toks.len() {
        if toks[i].kind != TokKind::Newline {
            return Some(i);
        }
        i += 1;
    }
    None
}

// ---------------- Python ----------------

fn parse_python(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    for line_toks in group_lines(toks) {
        let Some(first) = line_toks.first() else { continue };
        let line = first.line;
        if first.kind != TokKind::Ident {
            continue;
        }
        match first.text.as_str() {
            "def" => {
                if let Some(t) = line_toks.get(1) {
                    if t.kind == TokKind::Ident {
                        push_def(out, raw_lines, &t.text, "fn", line, true);
                    }
                }
            }
            "async" => {
                if line_toks.get(1).is_some_and(|t| t.text == "def") {
                    if let Some(t) = line_toks.get(2) {
                        if t.kind == TokKind::Ident {
                            push_def(out, raw_lines, &t.text, "fn", line, true);
                        }
                    }
                }
            }
            "class" => {
                if let Some(t) = line_toks.get(1) {
                    if t.kind == TokKind::Ident {
                        push_def(out, raw_lines, &t.text, "class", line, true);
                    }
                }
            }
            "import" => {
                let mut i = 1;
                while i < line_toks.len() {
                    let mut path = String::new();
                    while i < line_toks.len()
                        && (line_toks[i].kind == TokKind::Ident || line_toks[i].text == ".")
                    {
                        if line_toks[i].text == "as" {
                            break;
                        }
                        path.push_str(&line_toks[i].text);
                        i += 1;
                    }
                    if !path.is_empty() {
                        out.imports.push(path);
                    }
                    while i < line_toks.len() && line_toks[i].text != "," {
                        i += 1;
                    }
                    i += 1;
                }
            }
            "from" => {
                let mut i = 1;
                let mut path = String::new();
                while i < line_toks.len() && line_toks[i].text != "import" {
                    path.push_str(&line_toks[i].text);
                    i += 1;
                }
                if !path.is_empty() {
                    for k in i + 1..line_toks.len() {
                        if line_toks[k].kind == TokKind::Ident && line_toks[k].text != "as" && line_toks[k - 1].text != "as" {
                            out.imports.push(format!("{path}:{}", line_toks[k].text));
                        }
                    }
                    out.imports.push(path);
                }
            }
            _ => {
                let raw = raw_lines.get(line.saturating_sub(1) as usize).copied().unwrap_or("");
                let at_col0 = !raw.starts_with(' ') && !raw.starts_with('\t');
                if at_col0 && line_toks.get(1).is_some_and(|t| t.text == "=") {
                    let is_lambda = line_toks.get(2).is_some_and(|t| t.text == "lambda");
                    let is_const = first.text.len() >= 2
                        && first.text.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
                        && first.text.chars().any(|c| c.is_ascii_uppercase());
                    if is_lambda {
                        push_def(out, raw_lines, &first.text, "fn", line, false);
                    } else if is_const {
                        push_def(out, raw_lines, &first.text, "const", line, false);
                    }
                }
            }
        }
    }
}

// ---------------- JavaScript / TypeScript ----------------

fn parse_js_ts(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    let mut depth = 0i32;
    let mut depths: Vec<i32> = Vec::new();
    let (mut module, mut either) = (false, false);
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Newline {
            i += 1;
            continue;
        }
        if t.kind != TokKind::Str && t.kind != TokKind::Ident {
            match t.text.as_str() {
                "{" | "(" | "[" => depth += 1,
                "}" | ")" | "]" => depth -= 1,
                _ => {}
            }
        }
        if t.kind == TokKind::Ident {
            let next = toks.get(i + 1).map_or("", |x| x.text.as_str());
            match t.text.as_str() {
                "import" if depth == 0 && next != "(" => module = true,
                "export" if depth == 0 => module = true,
                "require" if depth == 0 && next == "(" => module = true,
                "module" if next == "." => module = true,
                "module" if i > 0 && toks[i - 1].text == "typeof" => either = true,
                _ => {}
            }
            match t.text.as_str() {
                "function" => {
                    let mut j = i + 1;
                    if j < n && toks[j].text == "*" {
                        j += 1;
                    }
                    if j < n && toks[j].kind == TokKind::Ident {
                        push_def(out, raw_lines, &toks[j].text, "fn", toks[j].line, true);
                    }
                }
                "class" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, "class", toks[j].line, true);
                        }
                    }
                }
                "interface" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, "interface", toks[j].line, true);
                        }
                    }
                }
                "enum" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, "enum", toks[j].line, true);
                        }
                    }
                }
                "type" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            if let Some(k) = next_non_nl(toks, j + 1) {
                                if toks[k].text == "=" || toks[k].text == "<" {
                                    push_def(out, raw_lines, &toks[j].text, "type", toks[j].line, true);
                                }
                            }
                        }
                    }
                }
                "const" | "let" | "var" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            let mut k = j + 1;
                            while k < n && toks[k].kind != TokKind::Newline && toks[k].text != "=" && toks[k].text != ";" {
                                k += 1;
                            }
                            if k < n && toks[k].text == "=" && is_js_fn_rhs(toks, k + 1) {
                                push_def(out, raw_lines, &toks[j].text, "fn", toks[j].line, true);
                            }
                        }
                    }
                }
                "import" => {
                    let mut j = i + 1;
                    while j < n && toks[j].kind != TokKind::Newline && toks[j].text != ";" {
                        if toks[j].kind == TokKind::Str {
                            out.imports.push(toks[j].text.clone());
                            break;
                        }
                        j += 1;
                    }
                }
                "require" => {
                    if i + 2 < n && toks[i + 1].text == "(" && toks[i + 2].kind == TokKind::Str {
                        out.imports.push(toks[i + 2].text.clone());
                    }
                }
                "export" => {
                    let mut j = i + 1;
                    while j < n && toks[j].kind != TokKind::Newline && toks[j].text != ";" {
                        if toks[j].text == "from" {
                            if j + 1 < n && toks[j + 1].kind == TokKind::Str {
                                out.imports.push(toks[j + 1].text.clone());
                            }
                            break;
                        }
                        j += 1;
                    }
                }
                _ => {
                    // Browser JS globals: window.Foo = ..., globalThis.Foo = ..., self.Foo = ..., W.Foo = ...
                    if matches!(t.text.as_str(), "window" | "globalThis" | "self" | "global" | "W")
                        && i + 3 < n
                        && toks[i + 1].text == "."
                        && toks[i + 2].kind == TokKind::Ident
                        && toks[i + 3].text == "="
                    {
                        let prop = &toks[i + 2].text;
                        let named = prop.chars().next().is_some_and(|c| c.is_ascii_uppercase())
                            || (!prop.starts_with("on") && !is_browser_name(prop) && is_js_fn_rhs(toks, i + 4));
                        if prop.len() >= 2 && named {
                            push_def(out, raw_lines, prop, "global", toks[i + 2].line, true);
                        }
                    } else if i + 2 < n
                        && toks[i + 1].text == ":"
                        && (toks[i + 2].text == "function"
                            || (toks[i + 2].text == "async" && i + 3 < n && toks[i + 3].text == "function"))
                    {
                        push_def(out, raw_lines, &t.text, "method", t.line, false);
                    } else if !is_js_control(&t.text)
                        && i + 1 < n
                        && toks[i + 1].text == "("
                        && (i == 0 || toks[i - 1].kind == TokKind::Newline || toks[i - 1].text == "async" || toks[i - 1].text == "static")
                    {
                        if let Some(close) = find_matching_paren(toks, i + 1) {
                            if let Some(after) = next_non_nl(toks, close + 1) {
                                if toks[after].text == "{" {
                                    push_def(out, raw_lines, &t.text, "method", t.line, false);
                                }
                            }
                        }
                    }
                }
            }
        }
        depths.resize(out.defs.len(), depth);
        i += 1;
    }
    // A script's outermost names are everybody's; a module's only for who imports it; a name inside a function is
    // nobody else's. A file that is both (`typeof module`) counts as a script.
    let outer = if module && !either { Reach::Import } else { Reach::All };
    for (d, at) in out.defs.iter_mut().zip(depths) {
        d.reach = if d.kind == "global" {
            Reach::All
        } else if at <= 0 {
            outer
        } else if d.kind == "method" && outer == Reach::Import {
            Reach::Import
        } else {
            Reach::File
        };
    }
}

/// Names that in this file never stand alone for something from another file: members of another object, keys,
/// parameters and local variables.
fn js_own_names(toks: &[Tok]) -> HashSet<String> {
    let t: Vec<&Tok> = toks.iter().filter(|x| x.kind != TokKind::Newline).collect();
    let text = |i: usize| t.get(i).map_or("", |x| x.text.as_str());
    let ident = |i: usize| t.get(i).is_some_and(|x| x.kind == TokKind::Ident);
    let (mut own, mut loose, mut free) = (HashSet::<&str>::new(), HashSet::<&str>::new(), HashSet::<&str>::new());
    // the names a parameter list or a destructuring takes, from its opening bracket on
    fn taken<'a>(t: &[&'a Tok], open: usize, own: &mut HashSet<&'a str>) {
        let mut d = 0i32;
        for k in open..t.len().min(open + 400) {
            match t[k].text.as_str() {
                "(" | "{" | "[" => d += 1,
                ")" | "}" | "]" => {
                    d -= 1;
                    if d == 0 {
                        return;
                    }
                }
                _ => {
                    let before = if k > 0 { t[k - 1].text.as_str() } else { "" };
                    if t[k].kind == TokKind::Ident && matches!(before, "(" | "{" | "[" | "," | ":" | "...") {
                        own.insert(t[k].text.as_str());
                    }
                }
            }
        }
    }
    for i in 0..t.len() {
        if !ident(i) {
            if text(i) == "=>" && i > 0 {
                if ident(i - 1) {
                    own.insert(text(i - 1));
                } else if text(i - 1) == ")" {
                    let mut d = 0i32;
                    for k in (i.saturating_sub(400)..i).rev() {
                        match text(k) {
                            ")" => d += 1,
                            "(" => {
                                d -= 1;
                                if d == 0 {
                                    taken(&t, k, &mut own);
                                    break;
                                }
                            }
                            _ => {}
                        }
                    }
                }
            }
            continue;
        }
        let (name, before) = (text(i), if i > 0 { text(i - 1) } else { "" });
        match name {
            "function" | "catch" => {
                let open = i + 1 + usize::from(ident(i + 1)) + usize::from(text(i + 1) == "*");
                if text(open) == "(" {
                    taken(&t, open, &mut own);
                }
            }
            "const" | "let" | "var" if before != "." => {
                let (mut d, mut expect) = (0i32, true);
                for k in i + 1..t.len().min(i + 4000) {
                    match text(k) {
                        "{" | "[" if expect => {
                            taken(&t, k, &mut own);
                            expect = false;
                            d += 1;
                        }
                        "(" | "{" | "[" => d += 1,
                        ")" | "}" | "]" => {
                            d -= 1;
                            if d < 0 {
                                break;
                            }
                        }
                        ";" | "of" | "in" if d == 0 => break,
                        "const" | "let" | "var" if d == 0 => break,
                        "," if d == 0 => expect = true,
                        x if expect && ident(k) => {
                            own.insert(x);
                            expect = false;
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }
        let member = before == "." || before == "?.";
        let from_window = member && i > 1 && matches!(text(i - 2), "window" | "globalThis" | "self" | "global" | "W");
        let key = text(i + 1) == ":" && matches!(before, "{" | ",");
        if from_window || (!member && !key) {
            free.insert(name);
        } else {
            loose.insert(name);
        }
    }
    // a parameter or a variable of that name anywhere in the file wins; a member or a key counts when nothing else does
    own.extend(loose.difference(&free));
    own.into_iter().map(str::to_string).collect()
}

fn is_js_fn_rhs(toks: &[Tok], start: usize) -> bool {
    let n = toks.len();
    let mut k = start;
    while k < n && toks[k].kind == TokKind::Newline {
        k += 1;
    }
    if k >= n {
        return false;
    }
    if toks[k].text == "async" {
        k += 1;
    }
    if k < n && toks[k].text == "function" {
        return true;
    }
    if k < n && toks[k].kind == TokKind::Ident && k + 1 < n && toks[k + 1].text == "=>" {
        return true;
    }
    if k < n && toks[k].text == "(" {
        if let Some(close) = find_matching_paren(toks, k) {
            let mut m = close + 1;
            while m < n && toks[m].kind != TokKind::Newline && toks[m].text != ";" && toks[m].text != "{" {
                if toks[m].text == "=>" {
                    return true;
                }
                m += 1;
            }
        }
    }
    false
}

/// The browser's own functions: a page that wraps one does not define it.
fn is_browser_name(s: &str) -> bool {
    matches!(
        s,
        "setTimeout" | "clearTimeout" | "setInterval" | "clearInterval" | "requestAnimationFrame" | "cancelAnimationFrame"
            | "fetch" | "alert" | "confirm" | "prompt" | "open" | "close" | "print" | "postMessage" | "queueMicrotask" | "matchMedia"
            | "getComputedStyle" | "atob" | "btoa" | "scrollTo" | "scrollBy" | "addEventListener" | "removeEventListener"
    )
}

fn is_js_control(s: &str) -> bool {
    matches!(
        s,
        "if" | "for" | "while" | "switch" | "catch" | "with" | "return" | "typeof" | "super" | "new"
    )
}

fn find_matching_paren(toks: &[Tok], open_idx: usize) -> Option<usize> {
    let mut depth = 0i32;
    let limit = (open_idx + 120).min(toks.len());
    for (idx, tok) in toks.iter().enumerate().take(limit).skip(open_idx) {
        if tok.text == "(" {
            depth += 1;
        } else if tok.text == ")" {
            depth -= 1;
            if depth == 0 {
                return Some(idx);
            }
        }
    }
    None
}

// ---------------- Java ----------------

fn parse_java(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "import" => {
                    let mut j = i + 1;
                    if j < n && toks[j].text == "static" {
                        j += 1;
                    }
                    let mut path = String::new();
                    while j < n && toks[j].text != ";" && toks[j].kind != TokKind::Newline {
                        path.push_str(&toks[j].text);
                        j += 1;
                    }
                    if !path.is_empty() {
                        out.imports.push(path);
                    }
                    i = j;
                }
                "class" | "interface" | "enum" | "record" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            let kind = if t.text == "record" { "class" } else { t.text.as_str() };
                            push_def(out, raw_lines, &toks[j].text, kind, toks[j].line, true);
                        }
                    }
                }
                _ => {}
            }
        }
        if t.kind == TokKind::Ident
            && !is_java_control(&t.text)
            && i + 1 < n
            && toks[i + 1].text == "("
            && i > 0
            && toks[i - 1].text != "new"
            && (toks[i - 1].kind == TokKind::Ident || toks[i - 1].text == ">" || toks[i - 1].text == "]")
        {
            if let Some(close) = find_matching_paren(toks, i + 1) {
                if let Some(after) = next_non_nl(toks, close + 1) {
                    if toks[after].text == "{" || toks[after].text == "throws" {
                        push_def(out, raw_lines, &t.text, "method", t.line, true);
                    } else if toks[after].text == ";" && prev_is_java_modifier(toks, i) {
                        push_def(out, raw_lines, &t.text, "method", t.line, false);
                    }
                }
            }
        }
        i += 1;
    }
}

fn is_java_control(s: &str) -> bool {
    matches!(
        s,
        "if" | "for" | "while" | "switch" | "catch" | "synchronized" | "return" | "new" | "super" | "this" | "assert" | "throw"
    )
}

fn prev_is_java_modifier(toks: &[Tok], i: usize) -> bool {
    let start = i.saturating_sub(6);
    toks[start..i].iter().any(|t| {
        matches!(
            t.text.as_str(),
            "public" | "private" | "protected" | "static" | "abstract" | "native" | "default"
        )
    })
}

// ---------------- Kotlin ----------------

fn parse_kotlin(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "import" => {
                    let mut j = i + 1;
                    let mut path = String::new();
                    while j < n && toks[j].kind != TokKind::Newline && toks[j].text != "as" {
                        path.push_str(&toks[j].text);
                        j += 1;
                    }
                    if !path.is_empty() {
                        out.imports.push(path);
                    }
                    i = j;
                }
                "fun" => {
                    let mut j = i + 1;
                    if j < n && toks[j].text == "<" {
                        let mut depth = 0;
                        while j < n {
                            if toks[j].text == "<" {
                                depth += 1;
                            } else if toks[j].text == ">" {
                                depth -= 1;
                                if depth == 0 {
                                    j += 1;
                                    break;
                                }
                            }
                            j += 1;
                        }
                    }
                    let mut name_tok = None;
                    while j < n && toks[j].text != "(" && toks[j].kind != TokKind::Newline {
                        if toks[j].kind == TokKind::Ident {
                            name_tok = Some(&toks[j]);
                        }
                        j += 1;
                    }
                    if let Some(nt) = name_tok {
                        push_def(out, raw_lines, &nt.text, "fn", nt.line, true);
                    }
                }
                "class" | "interface" | "object" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            let kind = if t.text == "object" { "class" } else { t.text.as_str() };
                            push_def(out, raw_lines, &toks[j].text, kind, toks[j].line, true);
                        }
                    }
                }
                "typealias" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, "type", toks[j].line, true);
                        }
                    }
                }
                _ => {}
            }
        }
        i += 1;
    }
}

// ---------------- C / C++ ----------------

fn parse_c_cpp(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    for line_toks in group_lines(toks) {
        if line_toks.len() >= 2 && line_toks[0].text == "#" && line_toks[1].kind == TokKind::Ident {
            match line_toks[1].text.as_str() {
                "include" => {
                    if let Some(t) = line_toks.get(2) {
                        if t.kind == TokKind::Str {
                            out.imports.push(t.text.clone());
                        } else if t.text == "<" {
                            let mut path = String::new();
                            for tok in line_toks.iter().skip(3) {
                                if tok.text == ">" {
                                    break;
                                }
                                path.push_str(&tok.text);
                            }
                            if !path.is_empty() {
                                out.imports.push(path);
                            }
                        }
                    }
                }
                "define" => {
                    if let Some(t) = line_toks.get(2) {
                        if t.kind == TokKind::Ident {
                            let func_like = line_toks.get(3).is_some_and(|x| x.text == "(");
                            push_def(out, raw_lines, &t.text, "macro", t.line, func_like);
                        }
                    }
                }
                _ => {}
            }
        }
    }

    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "struct" | "enum" | "union" | "class" | "namespace" => {
                    let mut j = i + 1;
                    if j < n && toks[j].text == "class" {
                        j += 1;
                    }
                    if j < n && toks[j].kind == TokKind::Ident {
                        let name = &toks[j].text;
                        let def_line = toks[j].line;
                        if let Some(k) = next_non_nl(toks, j + 1) {
                            let is_def = toks[k].text == "{" || toks[k].text == ":" || toks[k].text == "final";
                            if is_def {
                                let kind = match t.text.as_str() {
                                    "namespace" => "module",
                                    "union" => "struct",
                                    other => other,
                                };
                                push_def(out, raw_lines, name, kind, def_line, true);
                            }
                        }
                    }
                }
                "using"
                    if i + 2 < n
                        && toks[i + 1].kind == TokKind::Ident
                        && toks[i + 2].text == "=" =>
                {
                    push_def(out, raw_lines, &toks[i + 1].text, "type", toks[i + 1].line, true);
                }
                _ => {}
            }
        }

        if t.kind == TokKind::Ident
            && !is_c_control(&t.text)
            && i + 1 < n
            && toks[i + 1].text == "("
            && i > 0
            && (toks[i - 1].kind == TokKind::Ident
                || toks[i - 1].text == "*"
                || toks[i - 1].text == "&"
                || toks[i - 1].text == "::"
                || toks[i - 1].text == ">")
            && toks[i - 1].text != "define"
        {
            if let Some(close) = find_matching_paren(toks, i + 1) {
                let mut k = close + 1;
                while k < n
                    && (toks[k].kind == TokKind::Newline
                        || matches!(toks[k].text.as_str(), "const" | "noexcept" | "override" | "final"))
                {
                    k += 1;
                }
                let reach = if has_c_static_specifier(toks, i) {
                    Reach::File
                } else {
                    Reach::Import
                };
                if k < n && toks[k].text == "{" {
                    push_def_reach(out, raw_lines, &t.text, "fn", t.line, true, reach);
                } else if k < n && toks[k].text == ";" && is_top_level_line(raw_lines, t.line) {
                    push_def_reach(out, raw_lines, &t.text, "fn", t.line, false, reach);
                }
            }
        }
        i += 1;
    }
}

fn has_c_static_specifier(toks: &[Tok], fn_idx: usize) -> bool {
    let mut j = fn_idx;
    let limit = fn_idx.saturating_sub(10);
    while j > limit {
        j -= 1;
        let t = &toks[j];
        if t.kind == TokKind::Punct && matches!(t.text.as_str(), ";" | "{" | "}" | "#") {
            break;
        }
        if t.kind == TokKind::Ident && t.text == "static" {
            return true;
        }
    }
    false
}

fn is_c_control(s: &str) -> bool {
    matches!(
        s,
        "if" | "for" | "while" | "switch" | "catch" | "return" | "sizeof" | "typeof" | "alignof" | "decltype" | "defined"
    )
}

fn is_top_level_line(raw_lines: &[&str], line: u32) -> bool {
    let raw = raw_lines.get(line.saturating_sub(1) as usize).copied().unwrap_or("");
    !raw.starts_with(' ') && !raw.starts_with('\t') && !raw.starts_with('#')
}

// ---------------- Rust ----------------

fn parse_rust(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "fn" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, "fn", toks[j].line, true);
                        }
                    }
                }
                "struct" | "enum" | "trait" | "type" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, &t.text, toks[j].line, true);
                        }
                    }
                }
                "const" | "static" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        let j = if toks[j].text == "mut" {
                            next_non_nl(toks, j + 1).unwrap_or(j)
                        } else {
                            j
                        };
                        if j < n && toks[j].kind == TokKind::Ident && toks[j].text != "fn" {
                            push_def(out, raw_lines, &toks[j].text, "const", toks[j].line, true);
                        }
                    }
                }
                "mod" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            let name = &toks[j].text;
                            let is_external = next_non_nl(toks, j + 1)
                                .is_some_and(|k| toks[k].text == ";");
                            if is_external {
                                out.imports.push(name.clone());
                            } else {
                                push_def(out, raw_lines, name, "module", toks[j].line, true);
                            }
                        }
                    }
                }
                "macro_rules" => {
                    if i + 2 < n && toks[i + 1].text == "!" && toks[i + 2].kind == TokKind::Ident {
                        push_def(out, raw_lines, &toks[i + 2].text, "macro", toks[i + 2].line, true);
                    }
                }
                "use" => {
                    let mut j = i + 1;
                    let mut path = String::new();
                    while j < n && toks[j].text != ";" && toks[j].kind != TokKind::Newline {
                        if toks[j].text == "{" || toks[j].text == "as" {
                            break;
                        }
                        path.push_str(&toks[j].text);
                        j += 1;
                    }
                    let trimmed = path.trim_end_matches("::").to_string();
                    if !trimmed.is_empty() {
                        out.imports.push(trimmed);
                    }
                }
                _ => {}
            }
        }
        i += 1;
    }
}

// ---------------- Go ----------------

fn parse_go(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "func" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].text == "(" {
                            if let Some(close) = find_matching_paren(toks, j) {
                                if let Some(k) = next_non_nl(toks, close + 1) {
                                    if toks[k].kind == TokKind::Ident {
                                        push_def(out, raw_lines, &toks[k].text, "method", toks[k].line, true);
                                    }
                                }
                            }
                        } else if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, "fn", toks[j].line, true);
                        }
                    }
                }
                "type" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            let kind = next_non_nl(toks, j + 1)
                                .map(|k| match toks[k].text.as_str() {
                                    "struct" => "struct",
                                    "interface" => "interface",
                                    _ => "type",
                                })
                                .unwrap_or("type");
                            push_def(out, raw_lines, &toks[j].text, kind, toks[j].line, true);
                        }
                    }
                }
                "import" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Str {
                            out.imports.push(toks[j].text.clone());
                        } else if toks[j].text == "(" {
                            let mut k = j + 1;
                            while k < n && toks[k].text != ")" {
                                if toks[k].kind == TokKind::Str {
                                    out.imports.push(toks[k].text.clone());
                                }
                                k += 1;
                            }
                            i = k;
                        }
                    }
                }
                _ => {}
            }
        }
        i += 1;
    }
}

// ---------------- Shell ----------------

fn parse_shell(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    for line_toks in group_lines(toks) {
        let Some(first) = line_toks.first() else { continue };
        let line = first.line;
        if first.kind == TokKind::Ident && first.text == "function" {
            if let Some(t) = line_toks.get(1) {
                if t.kind == TokKind::Ident {
                    push_def_reach(out, raw_lines, &t.text, "fn", line, true, Reach::Import);
                }
            }
        } else if first.kind == TokKind::Ident
            && line_toks.len() >= 3
            && line_toks[1].text == "("
            && line_toks[2].text == ")"
        {
            let has_brace = line_toks.iter().skip(3).any(|t| t.text == "{");
            push_def_reach(out, raw_lines, &first.text, "fn", line, has_brace, Reach::Import);
        }

        // Scan commands on the line (split by ;, &&, ||, |) for sourced or executed scripts
        let mut cmd_start = 0usize;
        while cmd_start < line_toks.len() {
            let mut cmd_end = cmd_start;
            while cmd_end < line_toks.len()
                && !matches!(line_toks[cmd_end].text.as_str(), ";" | "&&" | "||" | "|")
            {
                cmd_end += 1;
            }
            let cmd = &line_toks[cmd_start..cmd_end];
            if !cmd.is_empty() {
                extract_shell_refs(cmd, out);
            }
            cmd_start = cmd_end + 1;
        }
    }
}

fn clean_shell_path(raw: &str) -> String {
    let mut s = raw.trim().trim_matches('"').trim_matches('\'').to_string();
    // Strip leading "$VAR/" or "${VAR}/" so "$DIR/helper.sh" resolves to "helper.sh"
    while s.starts_with('$') {
        if let Some(pos) = s.find('/') {
            s = s[pos + 1..].to_string();
        } else {
            break;
        }
    }
    s
}

fn collect_shell_arg(toks: &[Tok]) -> String {
    let mut spec = String::new();
    for t in toks {
        if matches!(t.text.as_str(), ";" | "&&" | "||" | "|" | ">" | "<" | "&") {
            break;
        }
        spec.push_str(&t.text);
    }
    clean_shell_path(&spec)
}

fn extract_shell_refs(cmd: &[Tok], out: &mut ParsedFile) {
    let first = &cmd[0];
    // 1. `source <file>` or `. <file>`
    if (first.text == "source" || first.text == ".") && cmd.len() >= 2 {
        let spec = collect_shell_arg(&cmd[1..]);
        if !spec.is_empty() {
            out.imports.push(spec);
        }
        return;
    }
    // 2. `sh <file>`, `bash <file>`, `zsh <file>` (skip leading -flags)
    if matches!(first.text.as_str(), "sh" | "bash" | "zsh") && cmd.len() >= 2 {
        let mut idx = 1;
        while idx < cmd.len() && cmd[idx].text == "-" {
            idx += 2;
        }
        if idx < cmd.len() {
            let spec = collect_shell_arg(&cmd[idx..]);
            if !spec.is_empty() && !spec.starts_with('-') {
                out.imports.push(spec);
            }
        }
        return;
    }
    // 3. Direct script execution by path/name: `./helper.sh`, `scripts/helper.sh`, `helper.sh`
    let joined = collect_shell_arg(cmd);
    for ext in [".sh", ".bash", ".zsh"] {
        if let Some(pos) = joined.find(ext) {
            let end = pos + ext.len();
            let candidate = &joined[..end];
            if !candidate.is_empty() {
                out.imports.push(candidate.to_string());
                return;
            }
        }
    }
}

// ---------------- Lua ----------------

fn parse_lua(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "function" => {
                    let is_local = i > 0 && toks[i - 1].kind == TokKind::Ident && toks[i - 1].text == "local";
                    let reach = if is_local { Reach::File } else { Reach::Import };
                    let mut j = i + 1;
                    let mut last_ident = None;
                    while j < n && (toks[j].kind == TokKind::Ident || toks[j].text == "." || toks[j].text == ":") {
                        if toks[j].kind == TokKind::Ident {
                            last_ident = Some(&toks[j]);
                        }
                        j += 1;
                    }
                    if let Some(nt) = last_ident {
                        push_def_reach(out, raw_lines, &nt.text, "fn", nt.line, true, reach);
                    }
                }
                "require" => {
                    if i + 1 < n && toks[i + 1].kind == TokKind::Str {
                        out.imports.push(toks[i + 1].text.clone());
                    } else if i + 2 < n && toks[i + 1].text == "(" && toks[i + 2].kind == TokKind::Str {
                        out.imports.push(toks[i + 2].text.clone());
                    }
                }
                _ => {
                    if i + 2 < n && toks[i + 1].text == "=" && toks[i + 2].text == "function" {
                        let is_local = i > 0 && toks[i - 1].kind == TokKind::Ident && toks[i - 1].text == "local";
                        let reach = if is_local { Reach::File } else { Reach::Import };
                        push_def_reach(out, raw_lines, &t.text, "fn", t.line, false, reach);
                    }
                }
            }
        }
        i += 1;
    }
}

// ---------------- Ruby ----------------

fn parse_ruby(toks: &[Tok], raw_lines: &[&str], out: &mut ParsedFile) {
    let n = toks.len();
    let mut i = 0;
    while i < n {
        let t = &toks[i];
        if t.kind == TokKind::Ident {
            match t.text.as_str() {
                "def" => {
                    let mut j = i + 1;
                    if j + 2 < n && toks[j].text == "self" && toks[j + 1].text == "." {
                        j += 2;
                    }
                    if j < n && toks[j].kind == TokKind::Ident {
                        push_def(out, raw_lines, &toks[j].text, "fn", toks[j].line, true);
                    }
                }
                "class" | "module" => {
                    if let Some(j) = next_non_nl(toks, i + 1) {
                        if toks[j].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j].text, &t.text, toks[j].line, true);
                        }
                    }
                }
                "require" | "require_relative" => {
                    if i + 1 < n && toks[i + 1].kind == TokKind::Str {
                        out.imports.push(toks[i + 1].text.clone());
                    } else if i + 2 < n && toks[i + 1].text == "(" && toks[i + 2].kind == TokKind::Str {
                        out.imports.push(toks[i + 2].text.clone());
                    }
                }
                "attr_reader" | "attr_writer" | "attr_accessor" => {
                    let mut j = i + 1;
                    while j < n && toks[j].kind != TokKind::Newline {
                        if toks[j].text == ":" && j + 1 < n && toks[j + 1].kind == TokKind::Ident {
                            push_def(out, raw_lines, &toks[j + 1].text, "method", toks[j + 1].line, false);
                        }
                        j += 1;
                    }
                }
                _ => {}
            }
        }
        i += 1;
    }
}

// ---------------- Keywords ----------------

fn lang_keywords(lang: Lang) -> &'static [&'static str] {
    match lang {
        Lang::Python => &[
            "False", "None", "True", "and", "as", "assert", "async", "await", "break", "class",
            "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global",
            "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise",
            "return", "try", "while", "with", "yield", "self", "cls",
        ],
        Lang::JavaScript | Lang::TypeScript => &[
            "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
            "debugger", "default", "delete", "do", "else", "enum", "export", "extends", "false",
            "finally", "for", "from", "function", "if", "implements", "import", "in", "instanceof",
            "interface", "let", "new", "null", "of", "package", "private", "protected", "public",
            "readonly", "return", "static", "super", "switch", "this", "throw", "true", "try",
            "type", "typeof", "undefined", "var", "void", "while", "with", "yield",
        ],
        Lang::Java => &[
            "abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class",
            "const", "continue", "default", "do", "double", "else", "enum", "extends", "false",
            "final", "finally", "float", "for", "goto", "if", "implements", "import", "instanceof",
            "int", "interface", "long", "native", "new", "null", "package", "private", "protected",
            "public", "record", "return", "short", "static", "strictfp", "super", "switch",
            "synchronized", "this", "throw", "throws", "transient", "true", "try", "var", "void",
            "volatile", "while",
        ],
        Lang::Kotlin => &[
            "as", "break", "class", "continue", "data", "do", "else", "enum", "false", "finally",
            "for", "fun", "if", "import", "in", "interface", "internal", "is", "null", "object",
            "open", "override", "package", "private", "protected", "public", "return", "sealed",
            "super", "suspend", "this", "throw", "true", "try", "typealias", "val", "var", "when",
            "while",
        ],
        Lang::C | Lang::Cpp => &[
            "auto", "bool", "break", "case", "catch", "char", "class", "const", "constexpr",
            "continue", "default", "delete", "do", "double", "else", "enum", "explicit", "extern",
            "false", "float", "for", "friend", "goto", "if", "inline", "int", "long", "mutable",
            "namespace", "new", "noexcept", "nullptr", "operator", "override", "private",
            "protected", "public", "register", "return", "short", "signed", "sizeof", "static",
            "struct", "switch", "template", "this", "throw", "true", "try", "typedef", "typename",
            "union", "unsigned", "using", "virtual", "void", "volatile", "while", "NULL",
        ],
        Lang::Rust => &[
            "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum",
            "extern", "false", "fn", "for", "if", "impl", "in", "let", "loop", "match", "mod",
            "move", "mut", "pub", "ref", "return", "self", "Self", "static", "struct", "super",
            "trait", "true", "type", "unsafe", "use", "where", "while",
        ],
        Lang::Go => &[
            "break", "case", "chan", "const", "continue", "default", "defer", "else", "fallthrough",
            "false", "for", "func", "go", "goto", "if", "import", "interface", "map", "nil",
            "package", "range", "return", "select", "struct", "switch", "true", "type", "var",
        ],
        Lang::Shell => &[
            "case", "do", "done", "elif", "else", "esac", "fi", "for", "function", "if", "in",
            "local", "return", "select", "then", "until", "while", "export", "readonly", "set",
        ],
        Lang::Lua => &[
            "and", "break", "do", "else", "elseif", "end", "false", "for", "function", "goto",
            "if", "in", "local", "nil", "not", "or", "repeat", "return", "then", "true", "until",
            "while",
        ],
        Lang::Ruby => &[
            "BEGIN", "END", "alias", "and", "begin", "break", "case", "class", "def", "defined",
            "do", "else", "elsif", "end", "ensure", "false", "for", "if", "in", "module", "next",
            "nil", "not", "or", "redo", "rescue", "retry", "return", "self", "super", "then",
            "true", "undef", "unless", "until", "when", "while", "yield",
        ],
    }
}
