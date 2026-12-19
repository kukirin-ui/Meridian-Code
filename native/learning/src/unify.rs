//! Anti-unification (kernel/unify): fixes that worked become rules with holes, and a rule rewrites new code.
//!
//! The algorithm is kernel/unify's (ported from Clean-Meridian's Kernel.java, bodies unchanged): the least general
//! pattern of two token lists by LCS alignment, each differing run one hole; a hole takes one or more tokens; a rule is
//! kept only when most of it is fixed, it matches every case it came from, and no case known to differ.
//!
//! On top of it, the way Getafix (Meta) and Google's learned-fix work go from fixes to rules: a pair of changed lines
//! from two proven fixes gives a wrong-side pattern and a fixed-side pattern; each fixed-side hole must be filled by one
//! wrong-side hole in both fixes (the hole map), or the rule cannot rewrite new code and is dropped. Every rule is then
//! checked against every proven line of its language: a line its wrong side matches must come out exactly as that
//! line's own fix, or the rule is refused (the regression guard). Tokens keep the spaces, so a rewrite is exact text.

use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};

/// ⁇: a hole in a mined rule
pub const HOLE: &str = "\u{2047}";

/// The least general pattern of a and b at token level (LCS alignment); differing runs become one HOLE each.
pub fn generalize(a: &[String], b: &[String]) -> Vec<String> {
    let (n, m) = (a.len(), b.len());
    let mut l = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            l[i][j] = if a[i] == b[j] { l[i + 1][j + 1] + 1 } else { l[i + 1][j].max(l[i][j + 1]) };
        }
    }
    let mut out = Vec::new();
    let (mut i, mut j, mut gap) = (0, 0, false);
    while i < n && j < m {
        if a[i] == b[j] {
            out.push(a[i].clone());
            i += 1;
            j += 1;
            gap = false;
        } else {
            if !gap {
                out.push(HOLE.to_string());
                gap = true;
            }
            if l[i + 1][j] >= l[i][j + 1] {
                i += 1;
            } else {
                j += 1;
            }
        }
    }
    if (i < n || j < m) && !gap {
        out.push(HOLE.to_string());
    }
    out
}

/// The tokens bound to each hole when pattern matches s, or None. Holes take one or more tokens (the first split wins).
pub fn matches(p: &[String], s: &[String]) -> Option<Vec<Vec<String>>> {
    let mut out = Vec::new();
    if go(p, 0, s, 0, &mut out, &mut 0) {
        Some(out)
    } else {
        None
    }
}

/// steps bounds the search: a pattern with many holes over a long line cannot run away (each call is one step)
fn go(p: &[String], pi: usize, s: &[String], si: usize, out: &mut Vec<Vec<String>>, steps: &mut u32) -> bool {
    *steps += 1;
    if *steps > 20_000 {
        return false;
    }
    if pi == p.len() {
        return si == s.len();
    }
    if p[pi] != HOLE {
        return si < s.len() && p[pi] == s[si] && go(p, pi + 1, s, si + 1, out, steps);
    }
    for end in si + 1..=s.len() {
        out.push(s[si..end].to_vec());
        if go(p, pi + 1, s, end, out, steps) {
            return true;
        }
        out.pop();
    }
    false
}

/// Share of a pattern that is fixed tokens, not holes (0..1).
pub fn specificity(p: &[String]) -> f64 {
    if p.is_empty() {
        return 0.0;
    }
    p.iter().filter(|t| *t != HOLE).count() as f64 / p.len() as f64
}

/// The guard for a mined rule: None = accepted, else the reason (kernel/unify's accept, word for word).
pub fn accept(p: &[String], sources: &[Vec<String>], counter: &[Vec<String>], min_specificity: f64) -> Option<String> {
    if specificity(p) < min_specificity {
        return Some(format!("too general: {}% fixed", (specificity(p) * 100.0).round() as i64));
    }
    if sources.iter().any(|s| matches(p, s).is_none()) {
        return Some("does not match a case it was mined from".into());
    }
    if counter.iter().any(|c| matches(p, c).is_some()) {
        return Some("also matches a case that is known to differ".into());
    }
    None
}

/// The page's toks(): words, runs of space, runs of other characters (ASCII \w, as JavaScript's regex). Lossless.
pub fn toks(t: &str) -> Vec<String> {
    fn class(c: char) -> u8 {
        if c.is_ascii_alphanumeric() || c == '_' {
            0
        } else if c.is_whitespace() {
            1
        } else {
            2
        }
    }
    let mut out: Vec<String> = Vec::new();
    let mut last = 255u8;
    for c in t.chars() {
        let k = class(c);
        if k == last {
            out.last_mut().unwrap().push(c);
        } else {
            out.push(c.to_string());
            last = k;
        }
    }
    out
}

fn indent_of(s: &str) -> &str {
    let n = s.len() - s.trim_start_matches([' ', '\t']).len();
    &s[..n]
}

/// A rule: the wrong side, the fixed side, and for each fixed-side hole the wrong-side hole that fills it.
#[derive(Clone, Debug, PartialEq)]
pub struct Rule {
    pub lang: String,
    pub wrong: Vec<String>,
    pub fixed: Vec<String>,
    pub map: Vec<usize>,
    pub support: Vec<String>,
}

impl Rule {
    /// the rewrite of one line (its indent kept), or None when the wrong side does not match it
    pub fn rewrite(&self, line: &str) -> Option<String> {
        let t = toks(line.trim());
        let b = matches(&self.wrong, &t)?;
        let mut out = String::from(indent_of(line));
        let mut k = 0;
        for tok in &self.fixed {
            if tok == HOLE {
                out.push_str(&b.get(*self.map.get(k)?)?.concat());
                k += 1;
            } else {
                out.push_str(tok);
            }
        }
        if out == line {
            None
        } else {
            Some(out)
        }
    }
    pub fn key(&self) -> String {
        format!("{}|{}=>{}|{:?}", self.lang, self.wrong.concat(), self.fixed.concat(), self.map)
    }
}

/// one changed line of one proven fix
struct Unit {
    card: String,
    lang: String,
    wrong: Vec<String>,
    fixed: Vec<String>,
    wrong_line: String,
    fixed_line: String,
}

const MAX_UNITS: usize = 300; // per language, the newest
const MAX_TOKENS: usize = 80;
const MAX_LINES: usize = 6;
/// token pairs aligned per language at most (about 0.3 s on the phone's big cores)
pub const WORK_BUDGET: u64 = 60_000_000;
pub const MIN_WRONG: f64 = 0.5;
pub const MIN_FIXED: f64 = 0.4;

fn units(cards: &[Value]) -> Vec<Unit> {
    let mut out = Vec::new();
    for c in cards {
        let (Some(w), Some(f)) = (c.get("wrong").and_then(Value::as_str), c.get("fixed").and_then(Value::as_str)) else { continue };
        if c.get("proven").and_then(Value::as_bool) == Some(false) {
            continue;
        }
        let lang = c.get("lang").and_then(Value::as_str).unwrap_or("").to_string();
        let id = c.get("id").map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string())).unwrap_or_default();
        let (wl, fl): (Vec<&str>, Vec<&str>) = (w.split('\n').collect(), f.split('\n').collect());
        if wl.len() != fl.len() || wl.len() > MAX_LINES {
            continue;
        }
        for (a, b) in wl.iter().zip(fl.iter()) {
            if a == b || a.trim().is_empty() {
                continue;
            }
            let (tw, tf) = (toks(a.trim()), toks(b.trim()));
            if tw.len() > MAX_TOKENS || tf.len() > MAX_TOKENS {
                continue;
            }
            out.push(Unit { card: id.clone(), lang: lang.clone(), wrong: tw, fixed: tf, wrong_line: a.trim().into(), fixed_line: b.trim().into() });
        }
    }
    out
}

/// for each fixed-side hole, the one wrong-side hole holding the same tokens in every binding pair
fn hole_map(bw: &[Vec<Vec<String>>], bf: &[Vec<Vec<String>>]) -> Option<Vec<usize>> {
    let holes = bf.first()?.len();
    let mut map = Vec::with_capacity(holes);
    for k in 0..holes {
        let h = (0..bw[0].len()).find(|&h| bw.iter().zip(bf.iter()).all(|(w, f)| w.get(h) == f.get(k)))?;
        map.push(h);
    }
    Some(map)
}

/// Rules from proven fixes, strongest first: pairs of changed lines of the same language become a rule when both sides
/// generalize with enough fixed, every fixed-side hole has its wrong-side hole, and no proven line contradicts it.
pub fn mine_rules(cards: &[Value], max_rules: usize) -> Vec<Rule> {
    let all = units(cards);
    let mut by_lang: BTreeMap<String, Vec<&Unit>> = BTreeMap::new();
    for u in &all {
        by_lang.entry(u.lang.clone()).or_default().push(u);
    }
    let mut kept: Vec<Rule> = Vec::new();
    for (lang, mut us) in by_lang {
        if us.len() > MAX_UNITS {
            us = us.split_off(us.len() - MAX_UNITS);
        }
        let mut seen: HashMap<String, ()> = HashMap::new();
        /* a pair whose two patterns were already tried gives the same rule again: skip it before the costly matching */
        let mut tried: HashMap<(Vec<String>, Vec<String>), ()> = HashMap::new();
        /* the alignment work of one language is bounded (token pairs compared), so a library of long lines cannot hold
        Core's answer for seconds; pairs are taken in a fixed order, so the same cards always give the same rules */
        let mut work: u64 = 0;
        'pairs: for i in 0..us.len() {
            for j in i + 1..us.len() {
                let (a, b) = (us[i], us[j]);
                if a.card == b.card {
                    continue;
                }
                work += (a.wrong.len() * b.wrong.len() + a.fixed.len() * b.fixed.len()) as u64;
                if work > WORK_BUDGET {
                    break 'pairs;
                }
                let w = generalize(&a.wrong, &b.wrong);
                if !w.iter().any(|t| t == HOLE) || specificity(&w) < MIN_WRONG {
                    continue;
                }
                let f = generalize(&a.fixed, &b.fixed);
                if specificity(&f) < MIN_FIXED {
                    continue;
                }
                if tried.insert((w.clone(), f.clone()), ()).is_some() {
                    continue;
                }
                let (Some(wa), Some(wb), Some(fa), Some(fb)) = (matches(&w, &a.wrong), matches(&w, &b.wrong), matches(&f, &a.fixed), matches(&f, &b.fixed))
                else {
                    continue;
                };
                let Some(map) = hole_map(&[wa, wb], &[fa, fb]) else { continue };
                let rule = Rule { lang: lang.clone(), wrong: w, fixed: f, map, support: Vec::new() };
                if seen.insert(rule.key(), ()).is_some() {
                    continue;
                }
                /* the regression guard over every proven line of this language */
                let mut support = Vec::new();
                let mut bad = false;
                for u in &us {
                    match rule.rewrite(&u.wrong_line) {
                        Some(out) if out == u.fixed_line => {
                            if !support.contains(&u.card) {
                                support.push(u.card.clone())
                            }
                        }
                        Some(_) => {
                            bad = true;
                            break;
                        }
                        None => {}
                    }
                }
                if !bad && support.len() >= 2 {
                    kept.push(Rule { support, ..rule });
                }
            }
        }
    }
    kept.sort_by(|x, y| {
        y.support
            .len()
            .cmp(&x.support.len())
            .then(specificity(&y.wrong).partial_cmp(&specificity(&x.wrong)).unwrap_or(std::cmp::Ordering::Equal))
            .then(x.key().cmp(&y.key()))
    });
    kept.truncate(max_rules);
    kept
}

pub fn rule_json(r: &Rule) -> Value {
    let n = r.support.len() as f64;
    json!({
        "lang": r.lang, "wrong": r.wrong.concat(), "fixed": r.fixed.concat(),
        "wrongTokens": r.wrong, "fixedTokens": r.fixed, "map": r.map,
        "support": r.support, "confidence": (n + 1.0) / (n + 2.0), "specificity": specificity(&r.wrong)
    })
}

pub fn rule_from(v: &Value) -> Option<Rule> {
    let s = |k: &str| -> Option<Vec<String>> { v.get(k)?.as_array()?.iter().map(|x| x.as_str().map(str::to_string)).collect() };
    let map = v.get("map")?.as_array()?.iter().map(|x| x.as_u64().map(|n| n as usize)).collect::<Option<Vec<_>>>()?;
    Some(Rule {
        lang: v.get("lang").and_then(Value::as_str).unwrap_or("").into(),
        wrong: s("wrongTokens")?,
        fixed: s("fixedTokens")?,
        map,
        support: s("support").unwrap_or_default(),
    })
}

/// Each line of each file a rule rewrites: {file, line (1-based), text, rule (its place in rules)}. At most `max`.
pub fn apply_rules(rules: &[Rule], lang: &str, files: &[(String, Vec<String>)], max: usize) -> Vec<Map<String, Value>> {
    let mut out = Vec::new();
    for (ri, r) in rules.iter().enumerate() {
        if r.lang != lang {
            continue;
        }
        for (path, lines) in files {
            for (i, l) in lines.iter().enumerate() {
                if out.len() >= max {
                    return out;
                }
                if let Some(t) = r.rewrite(l) {
                    let mut m = Map::new();
                    m.insert("file".into(), json!(path));
                    m.insert("line".into(), json!(i + 1));
                    m.insert("text".into(), json!(t));
                    m.insert("rule".into(), json!(ri));
                    out.push(m);
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn v(s: &[&str]) -> Vec<String> {
        s.iter().map(|x| x.to_string()).collect()
    }

    /// kernel/unify's own case (Core's KernelTest): two fixes become one rule; the guard keeps it, refuses a loose one
    #[test]
    fn two_fixes_become_one_guarded_rule() {
        let (f1, f2) = (v(&["pip", "install", "numpy", "upgrade"]), v(&["pip", "install", "pandas", "upgrade"]));
        let rule = generalize(&f1, &f2);
        assert_eq!(rule, v(&["pip", "install", HOLE, "upgrade"]));
        assert!(matches(&rule, &v(&["pip", "install", "scipy", "upgrade"])).is_some());
        assert_eq!(accept(&rule, &[f1, f2], &[v(&["pip", "uninstall", "numpy"])], 0.6), None);
        let loose = generalize(&v(&["a", "b", "c"]), &v(&["x", "y", "z"]));
        assert!(accept(&loose, &[], &[], 0.6).is_some());
    }

    #[test]
    fn tokens_are_lossless() {
        let s = "  print(x[0],  'a b')  # done";
        assert_eq!(toks(s).concat(), s);
        assert_eq!(toks("a+=b"), v(&["a", "+=", "b"]));
    }

    fn card(id: &str, lang: &str, w: &str, f: &str) -> Value {
        json!({"id": id, "lang": lang, "proven": true, "wrong": w, "fixed": f})
    }

    /// what replay cannot do: the fix carries the line's own name, so it must come from the hole, not the old card
    #[test]
    fn a_rule_moves_the_lines_own_names() {
        let cards = vec![card("a", "python", "print total", "print(total)"), card("b", "python", "print name", "print(name)")];
        let rules = mine_rules(&cards, 10);
        assert_eq!(rules.len(), 1, "{rules:?}");
        assert_eq!(rules[0].rewrite("    print count").as_deref(), Some("    print(count)"));
        assert_eq!(rules[0].rewrite("print(count)"), None);
    }

    #[test]
    fn a_rule_holds_across_names_and_keys() {
        let cards =
            vec![card("a", "python", "v = conf.get(port)", "v = conf.get(port, None)"), card("b", "python", "v = opts.get(mode)", "v = opts.get(mode, None)")];
        let r = mine_rules(&cards, 10);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].rewrite("v = env.get(home)").as_deref(), Some("v = env.get(home, None)"));
    }

    /// the regression guard: a proven line the rule would turn into something else than its own fix refuses the rule
    #[test]
    fn a_contradicted_rule_is_refused() {
        let cards = vec![
            card("a", "python", "print total", "print(total)"),
            card("b", "python", "print name", "print(name)"),
            card("c", "python", "print err", "print(err, file=sys.stderr)"),
        ];
        let rules = mine_rules(&cards, 10);
        assert!(rules.iter().all(|r| r.rewrite("print err").as_deref() != Some("print(err)")), "{rules:?}");
    }

    #[test]
    fn languages_and_unmapped_holes_stay_apart() {
        /* a fix that brings a new name in (not from the line) has no wrong-side hole for it: no rule */
        let cards = vec![
            card("a", "js", "x = 1", "let x = 1"),
            card("b", "python", "y = 2", "let y = 2"),
            card("c", "go", "f(a)", "g(b)"),
            card("d", "go", "f(c)", "g(d)"),
        ];
        assert!(mine_rules(&cards, 10).is_empty());
    }

    #[test]
    fn rules_apply_and_travel_as_json() {
        let cards = vec![card("a", "python", "print total", "print(total)"), card("b", "python", "print name", "print(name)")];
        let r = mine_rules(&cards, 10);
        let back = rule_from(&rule_json(&r[0])).unwrap();
        assert_eq!(back, r[0]);
        let files = vec![("m.py".to_string(), vec!["x = 1".to_string(), "  print x".to_string()])];
        let a = apply_rules(&[back], "python", &files, 5);
        assert_eq!(a.len(), 1);
        assert_eq!(a[0]["line"], 2);
        assert_eq!(a[0]["text"], "  print(x)");
        assert!(apply_rules(&r, "go", &files, 5).is_empty());
    }

    #[test]
    fn a_long_line_cannot_run_away() {
        let p: Vec<String> = (0..12).flat_map(|_| [HOLE.to_string(), "a".to_string()]).collect();
        let s: Vec<String> = (0..80).map(|_| "a".to_string()).chain(std::iter::once("b".to_string())).collect();
        assert!(matches(&p, &s).is_none());
    }
}

#[cfg(test)]
mod on_real_cards {
    /// the 452 proven cards of fixer/struct's golden set: mining stays fast and every kept rule passes its own guard
    #[test]
    fn real_cards() {
        let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixer/struct/src/test/resources/cases.json");
        let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap();
        let cards = v["cards"].as_array().unwrap();
        let t = std::time::Instant::now();
        let rules = super::mine_rules(cards, 50);
        let ms = t.elapsed().as_millis();
        eprintln!("{} cards -> {} rules in {} ms", cards.len(), rules.len(), ms);
        for r in &rules {
            eprintln!("  {:?} => {:?} ({} cards)", r.wrong.concat(), r.fixed.concat(), r.support.len());
            assert!(r.support.len() >= 2);
        }
        assert!(ms < 5000, "mining took {ms} ms");
    }
}
