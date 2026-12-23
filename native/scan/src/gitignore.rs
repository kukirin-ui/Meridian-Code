//! Hierarchical `.gitignore` parser and matcher.

use std::path::Path;

#[derive(Clone, Debug)]
struct Rule {
    base: String,
    pattern: String,
    negated: bool,
    dir_only: bool,
    anchored: bool,
}

#[derive(Clone, Debug, Default)]
pub struct GitIgnore {
    rules: Vec<Rule>,
}

impl GitIgnore {
    pub fn new() -> Self {
        Self { rules: Vec::new() }
    }

    /// Loads a `.gitignore` file located at `dir_rel` (empty string for repo root) if it exists.
    pub fn load_dir(&mut self, dir_abs: &Path, dir_rel: &str) {
        let path = dir_abs.join(".gitignore");
        let Ok(text) = std::fs::read_to_string(&path) else {
            return;
        };
        self.add_rules(&text, dir_rel);
    }

    /// Adds rules from gitignore text anchored at `dir_rel`.
    pub fn add_rules(&mut self, text: &str, dir_rel: &str) {
        let base = dir_rel.trim_matches('/').to_string();
        for raw_line in text.lines() {
            let line = trim_unescaped_trailing_spaces(raw_line);
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            let mut pat = line.as_str();
            let negated = if let Some(rest) = pat.strip_prefix('!') {
                pat = rest;
                true
            } else {
                false
            };
            if let Some(rest) = pat.strip_prefix("\\#") {
                pat = rest;
                let mut s = String::from("#");
                s.push_str(pat);
                self.push_rule(base.clone(), s, negated);
                continue;
            }
            if let Some(rest) = pat.strip_prefix("\\!") {
                let mut s = String::from("!");
                s.push_str(rest);
                self.push_rule(base.clone(), s, negated);
                continue;
            }
            self.push_rule(base.clone(), pat.to_string(), negated);
        }
    }

    fn push_rule(&mut self, base: String, mut pat: String, negated: bool) {
        let dir_only = pat.ends_with('/');
        if dir_only {
            while pat.ends_with('/') {
                pat.pop();
            }
        }
        if pat.is_empty() {
            return;
        }
        let leading_slash = pat.starts_with('/');
        if leading_slash {
            pat = pat.trim_start_matches('/').to_string();
        }
        if pat.is_empty() {
            return;
        }
        let anchored = leading_slash || pat.contains('/');
        self.rules.push(Rule {
            base,
            pattern: pat,
            negated,
            dir_only,
            anchored,
        });
    }

    /// Returns true if `rel_path` (forward-slash, relative to repo root) is ignored.
    pub fn is_ignored(&self, rel_path: &str, is_dir: bool) -> bool {
        let mut ignored = false;
        for rule in &self.rules {
            if rule.dir_only && !is_dir {
                continue;
            }
            let sub = if rule.base.is_empty() {
                rel_path
            } else if let Some(rest) = rel_path.strip_prefix(&rule.base) {
                if let Some(stripped) = rest.strip_prefix('/') {
                    stripped
                } else {
                    continue;
                }
            } else {
                continue;
            };
            let matched = if rule.anchored {
                glob_match(&rule.pattern, sub)
            } else {
                let name = sub.rsplit('/').next().unwrap_or(sub);
                glob_match(&rule.pattern, name) || glob_match(&rule.pattern, sub)
            };
            if matched {
                ignored = !rule.negated;
            }
        }
        ignored
    }
}

fn trim_unescaped_trailing_spaces(line: &str) -> String {
    let bytes = line.as_bytes();
    let mut end = bytes.len();
    while end > 0 && bytes[end - 1] == b'\r' {
        end -= 1;
    }
    while end > 0 && (bytes[end - 1] == b' ' || bytes[end - 1] == b'\t') {
        if end >= 2 && bytes[end - 2] == b'\\' {
            break;
        }
        end -= 1;
    }
    line[..end].to_string()
}

/// Matches a gitignore glob pattern against a slash-separated relative path.
pub fn glob_match(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.chars().collect();
    let t: Vec<char> = text.chars().collect();
    glob_match_rec(&p, &t)
}

fn glob_match_rec(p: &[char], t: &[char]) -> bool {
    let mut pi = 0usize;
    let mut ti = 0usize;
    while pi < p.len() {
        if p[pi] == '*' {
            // Check for "**"
            if pi + 1 < p.len() && p[pi + 1] == '*' {
                let mut next_pi = pi + 2;
                if next_pi < p.len() && p[next_pi] == '/' {
                    next_pi += 1;
                }
                if next_pi == p.len() {
                    return true;
                }
                for k in ti..=t.len() {
                    if (k == ti || t[k - 1] == '/') && glob_match_rec(&p[next_pi..], &t[k..]) {
                        return true;
                    }
                }
                return false;
            }
            // Single '*': matches anything except '/'
            let next_pi = pi + 1;
            let mut k = ti;
            loop {
                if glob_match_rec(&p[next_pi..], &t[k..]) {
                    return true;
                }
                if k >= t.len() || t[k] == '/' {
                    return false;
                }
                k += 1;
            }
        } else if p[pi] == '?' {
            if ti >= t.len() || t[ti] == '/' {
                return false;
            }
            pi += 1;
            ti += 1;
        } else if p[pi] == '[' {
            if ti >= t.len() || t[ti] == '/' {
                return false;
            }
            if let Some((matched, next_pi)) = match_char_class(&p[pi..], t[ti]) {
                if !matched {
                    return false;
                }
                pi += next_pi;
                ti += 1;
            } else {
                // Treat unclosed '[' literally
                if t[ti] != '[' {
                    return false;
                }
                pi += 1;
                ti += 1;
            }
        } else if p[pi] == '\\' && pi + 1 < p.len() {
            if ti >= t.len() || t[ti] != p[pi + 1] {
                return false;
            }
            pi += 2;
            ti += 1;
        } else {
            if ti >= t.len() || t[ti] != p[pi] {
                return false;
            }
            pi += 1;
            ti += 1;
        }
    }
    ti == t.len()
}

fn match_char_class(p: &[char], ch: char) -> Option<(bool, usize)> {
    // p[0] == '['
    let mut i = 1;
    if i >= p.len() {
        return None;
    }
    let negate = p[i] == '!' || p[i] == '^';
    if negate {
        i += 1;
    }
    let mut matched = false;
    let start = i;
    while i < p.len() {
        if p[i] == ']' && i > start {
            return Some((if negate { !matched } else { matched }, i + 1));
        }
        if i + 2 < p.len() && p[i + 1] == '-' && p[i + 2] != ']' {
            if ch >= p[i] && ch <= p[i + 2] {
                matched = true;
            }
            i += 3;
        } else {
            if ch == p[i] {
                matched = true;
            }
            i += 1;
        }
    }
    None
}
