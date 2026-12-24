//! Structural retrieval over proven fixes, model-free: which earlier fix looks most like this failure, and which proven
//! fixes of the same shape make a template. Ported from fixer/struct (Struct.java, itself Parallel's meridian-struct.js)
//! with the same results to the last bit: held by fixer/struct's golden file (257 questions over 452 cards), checked in
//! this crate's tests.
//!
//!   shape: code with every string, path, number and name made a typed slot (<STR> <PATH> <NUM> <VAR>); the same shape is 1
//!   tfidf: cosine of tf/len * idf vectors; bm25: BM25 (k1 1.2, b 0.75), squashed bm/(bm+2)
//!   score = 0.35 * shape + 0.30 * tfidf + 0.35 * bm25, rounded half up to 6 places from the exact binary value
//!   (JavaScript's and BigDecimal's way); a card counts above 0.05
//!
//! Text is handled as UTF-16 units, as Java and JavaScript do, so every boundary, slice and count is the same.

use javacompat::strict_log;
use serde_json::Value;
use std::collections::HashMap;

pub const SHAPE_WEIGHT: f64 = 0.35;
pub const TFIDF_WEIGHT: f64 = 0.30;
pub const BM25_WEIGHT: f64 = 0.35;

/* ---------------------------------------------------------------- characters */

/// JavaScript's \s (Js.SPACE in kernel/jscompat)
fn space(c: u16) -> bool {
    matches!(c, 0x09 | 0x0A | 0x0B | 0x0C | 0x0D | 0x20 | 0xA0 | 0x1680 | 0x2028 | 0x2029 | 0x202F | 0x205F | 0x3000 | 0xFEFF) || (0x2000..=0x200A).contains(&c)
}
/// JavaScript's \w: ASCII letters, digits and _
fn word(c: u16) -> bool {
    (b'a' as u16..=b'z' as u16).contains(&c) || (b'A' as u16..=b'Z' as u16).contains(&c) || digit(c) || c == b'_' as u16
}
fn digit(c: u16) -> bool {
    (b'0' as u16..=b'9' as u16).contains(&c)
}
fn line_terminator(c: u16) -> bool {
    matches!(c, 0x0A | 0x0D | 0x2028 | 0x2029)
}
fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}
/// \b at i: a word unit on one side and not on the other
fn boundary(t: &[u16], i: usize) -> bool {
    let before = i > 0 && word(t[i - 1]);
    let after = i < t.len() && word(t[i]);
    before != after
}

/* ---------------------------------------------------------------- the shape */

#[derive(Clone, Copy, PartialEq)]
enum Slot {
    Str,
    Path,
    Num,
    Var,
}

/// the lexer's one match at i: which slot and where it ends (the alternatives in their order, as the regular expression
/// tries them: a string, a path, a number, a name)
fn lex_at(t: &[u16], i: usize) -> Option<(Slot, usize)> {
    let c = t[i];
    // "..." and '...' with backslash escapes (a backslash takes any unit but a line terminator), `...`
    if c == b'"' as u16 || c == b'\'' as u16 {
        let mut j = i + 1;
        while j < t.len() {
            if t[j] == c {
                return Some((Slot::Str, j + 1));
            }
            if t[j] == b'\\' as u16 {
                if j + 1 < t.len() && !line_terminator(t[j + 1]) {
                    j += 2;
                    continue;
                }
                break;
            }
            j += 1;
        }
    } else if c == b'`' as u16 {
        if let Some(k) = t[i + 1..].iter().position(|&x| x == b'`' as u16) {
            return Some((Slot::Str, i + 1 + k + 1));
        }
    }
    // a path: / or ~/ ./ ../ and a name with a letter in it (x /2 is a division), to a space or one of , ; ) ] }
    let at = |k: usize, ch: u8| k < t.len() && t[k] == ch as u16;
    let start = if c == b'/' as u16 {
        Some(i + 1)
    } else if (c == b'~' as u16 || c == b'.' as u16) && at(i + 1, b'/') {
        Some(i + 2)
    } else if c == b'.' as u16 && at(i + 1, b'.') && at(i + 2, b'/') {
        Some(i + 3)
    } else {
        None
    };
    let named = |s: usize| {
        let name = |u: u16| word(u) || matches!(u, 0x2E | 0x7E | 0x2B | 0x40 | 0x2D);
        t[s..].iter().take_while(|&&u| name(u)).any(|&u| word(u) && !digit(u) || u == b'~' as u16)
    };
    if let Some(s) = start.filter(|&s| named(s)) {
        let mut j = s;
        while j < t.len() && !space(t[j]) && !matches!(t[j], 0x2C | 0x3B | 0x29 | 0x5D | 0x7D) {
            j += 1;
        }
        if j > s {
            return Some((Slot::Path, j));
        }
    }
    // \b\d+(?:\.\d+)?\b
    if digit(c) && boundary(t, i) {
        let mut j = i;
        while j < t.len() && digit(t[j]) {
            j += 1;
        }
        if j + 1 < t.len() && t[j] == b'.' as u16 && digit(t[j + 1]) {
            let mut k = j + 1;
            while k < t.len() && digit(t[k]) {
                k += 1;
            }
            if boundary(t, k) {
                return Some((Slot::Num, k));
            }
        }
        if boundary(t, j) {
            return Some((Slot::Num, j));
        }
    }
    // \b[A-Za-z_][A-Za-z0-9_]*\b
    if (word(c) && !digit(c)) && boundary(t, i) {
        let mut j = i + 1;
        while j < t.len() && word(t[j]) {
            j += 1;
        }
        return Some((Slot::Var, j));
    }
    None
}

/// the shape of a text: strings, paths, numbers and names become <STR> <PATH> <NUM> <VAR>; runs of space are one space
pub fn abstract_text(s: &str) -> String {
    let t = units(s);
    let mut out: Vec<u16> = Vec::with_capacity(t.len());
    let mut i = 0;
    while i < t.len() {
        if let Some((slot, end)) = lex_at(&t, i) {
            let rep = match slot {
                Slot::Str => " <STR> ",
                Slot::Path => " <PATH> ",
                Slot::Num => " <NUM> ",
                Slot::Var => " <VAR> ",
            };
            out.extend(rep.encode_utf16());
            i = end;
        } else {
            out.push(t[i]);
            i += 1;
        }
    }
    // \s+ -> " ", then trim the same spaces
    let mut col: Vec<u16> = Vec::with_capacity(out.len());
    let mut in_space = false;
    for &u in &out {
        if space(u) {
            if !in_space {
                col.push(b' ' as u16);
            }
            in_space = true;
        } else {
            col.push(u);
            in_space = false;
        }
    }
    let a = col.iter().position(|&u| !space(u)).unwrap_or(col.len());
    let b = col.iter().rposition(|&u| !space(u)).map_or(a, |p| p + 1);
    String::from_utf16_lossy(&col[a..b.max(a)])
}

/* ---------------------------------------------------------------- tokens */

/// a token as a key: its UTF-16 units (a lone surrogate half stays itself, as in Java)
type Tok = Vec<u16>;

/// the tokens of a text, lower-cased: names, <slots>, numbers, and every other unit that is not space (a character
/// outside the basic plane is two tokens, one per UTF-16 unit, as Java's Js.units splits it)
pub fn toks(s: &str) -> Vec<Tok> {
    let t = units(&s.to_lowercase());
    let mut out = Vec::new();
    let mut i = 0;
    let is_lower = |c: u16| (b'a' as u16..=b'z' as u16).contains(&c);
    while i < t.len() {
        let c = t[i];
        if is_lower(c) || c == b'_' as u16 {
            let mut j = i + 1;
            while j < t.len() && (is_lower(t[j]) || digit(t[j]) || t[j] == b'_' as u16) {
                j += 1;
            }
            out.push(t[i..j].to_vec());
            i = j;
            continue;
        }
        if c == b'<' as u16 {
            if let Some(k) = t[i + 1..].iter().position(|&x| x == b'>' as u16) {
                // one sign only when nothing but a name is in it: a < b && c > d is a comparison
                let name = |u: u16| is_lower(u) || digit(u) || matches!(u, 0x5F | 0x3A | 0x2E | 0x2F);
                if k >= 1 && t[i + 1..i + 1 + k].iter().all(|&u| name(u)) {
                    out.push(t[i..i + 1 + k + 1].to_vec());
                    i = i + 1 + k + 1;
                    continue;
                }
            }
        }
        if digit(c) {
            let mut j = i;
            while j < t.len() && digit(t[j]) {
                j += 1;
            }
            if j + 1 < t.len() && t[j] == b'.' as u16 && digit(t[j + 1]) {
                j += 1;
                while j < t.len() && digit(t[j]) {
                    j += 1;
                }
            }
            out.push(t[i..j].to_vec());
            i = j;
            continue;
        }
        if space(c) {
            i += 1;
            continue;
        }
        // one character (a surrogate pair is one character to Java's regex, then split into its two units)
        if (0xD800..0xDC00).contains(&c) && i + 1 < t.len() && (0xDC00..0xE000).contains(&t[i + 1]) {
            out.push(vec![c]);
            out.push(vec![t[i + 1]]);
            i += 2;
        } else {
            out.push(vec![c]);
            i += 1;
        }
    }
    out
}

/* ---------------------------------------------------------------- the corpus */

pub struct Stats {
    pub n: usize,
    pub avgdl: f64,
    pub df: HashMap<Tok, i64>,
}

pub fn corpus_stats(docs: &[String]) -> Stats {
    let mut df: HashMap<Tok, i64> = HashMap::new();
    let mut total: i64 = 0;
    for d in docs {
        let ts = toks(d);
        total += ts.len() as i64;
        let mut seen: std::collections::HashSet<&Tok> = std::collections::HashSet::new();
        for t in &ts {
            if seen.insert(t) {
                *df.entry(t.clone()).or_insert(0) += 1;
            }
        }
    }
    let avgdl = if docs.is_empty() { 0.0 } else { total as f64 / docs.len() as f64 };
    Stats { n: docs.len(), avgdl, df }
}

fn idf(term: &Tok, s: &Stats) -> f64 {
    let df = *s.df.get(term).unwrap_or(&0) as f64;
    strict_log(1.0 + (s.n as f64 - df + 0.5) / (df + 0.5))
}

/// JavaScript's array-index key (Js.index): digits only, no leading zero, below 2^32 - 1
fn index_key(k: &Tok) -> Option<u64> {
    if k.is_empty() || k.len() > 10 || !k.iter().all(|&c| digit(c)) || (k.len() > 1 && k[0] == b'0' as u16) {
        return None;
    }
    let v: u64 = k.iter().fold(0u64, |a, &c| a * 10 + (c - b'0' as u16) as u64);
    if v < 4_294_967_295 {
        Some(v)
    } else {
        None
    }
}

/// tokens in the order JavaScript gives an object's keys: index-like ascending, then the rest as first seen
fn key_order(inserted: &[Tok]) -> Vec<Tok> {
    let mut idx: Vec<(u64, Tok)> = Vec::new();
    let mut rest: Vec<Tok> = Vec::new();
    for k in inserted {
        match index_key(k) {
            Some(v) => idx.push((v, k.clone())),
            None => rest.push(k.clone()),
        }
    }
    idx.sort_by_key(|(v, _)| *v);
    let mut out: Vec<Tok> = idx.into_iter().map(|(_, k)| k).collect();
    out.extend(rest);
    out
}

/// counts in first-seen order
fn counts(ts: &[Tok]) -> (Vec<Tok>, HashMap<Tok, i64>) {
    let mut order = Vec::new();
    let mut m: HashMap<Tok, i64> = HashMap::new();
    for t in ts {
        let e = m.entry(t.clone()).or_insert(0);
        if *e == 0 {
            order.push(t.clone());
        }
        *e += 1;
    }
    (order, m)
}

fn vector(ts: &[Tok], s: &Stats) -> Vec<(Tok, f64)> {
    let (order, tf) = counts(ts);
    let n = if ts.is_empty() { 1.0 } else { ts.len() as f64 };
    key_order(&order)
        .into_iter()
        .map(|t| {
            let w = (tf[&t] as f64 / n) * idf(&t, s);
            (t, w)
        })
        .collect()
}

fn cosine(a: &[(Tok, f64)], b: &[(Tok, f64)]) -> f64 {
    let bm: HashMap<&Tok, f64> = b.iter().map(|(k, v)| (k, *v)).collect();
    let (mut dot, mut aa, mut bb) = (0.0f64, 0.0f64, 0.0f64);
    for (k, v) in a {
        let o = bm.get(k).copied().unwrap_or(0.0);
        dot += v * o;
        aa += v * v;
    }
    for (_, x) in b {
        bb += x * x;
    }
    if aa != 0.0 && bb != 0.0 {
        dot / (aa * bb).sqrt()
    } else {
        0.0
    }
}

/// kernel/text's BM25 (k1 1.2, b 0.75): every query token, repeats too, in query order
fn bm25(query: &[Tok], doc: &[Tok], df: &HashMap<Tok, i64>, n: usize, avgdl: f64) -> f64 {
    let (_, tf) = counts(doc);
    let dl = doc.len() as f64;
    let avg = if avgdl > 1e-9 { avgdl } else { 1e-9 };
    let mut s = 0.0f64;
    for q in query {
        if let Some(&f) = tf.get(q) {
            let d = *df.get(q).unwrap_or(&0) as f64;
            let idf = strict_log(1.0 + (n as f64 - d + 0.5) / (d + 0.5));
            let f = f as f64;
            s += 1.0 * idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * dl / avg));
        }
    }
    s
}

/// JavaScript's toFixed and BigDecimal.setScale(HALF_UP): the exact binary value rounded half up, read back as a double
pub fn to_fixed(x: f64, digits: u32) -> f64 {
    if !x.is_finite() || x.abs() >= 1e21 {
        return x;
    }
    if x == 0.0 {
        return x;
    }
    let neg = x < 0.0;
    let bits = x.abs().to_bits();
    let exp_bits = ((bits >> 52) & 0x7FF) as i32;
    let frac = bits & ((1u64 << 52) - 1);
    let (m, e) = if exp_bits == 0 { (frac, -1074) } else { (frac | (1u64 << 52), exp_bits - 1075) };
    let scale = 10u128.pow(digits);
    let q: u128 = if e >= 0 {
        (m as u128) * scale * (1u128 << e.min(60)) // |x| < 1e21 keeps this small enough
    } else {
        let sh = (-e) as u32;
        let num = (m as u128) * scale;
        if sh >= 127 {
            0
        } else {
            let q = num >> sh;
            let r = num - (q << sh);
            let half = 1u128 << (sh - 1);
            if r >= half {
                q + 1
            } else {
                q
            }
        }
    };
    let ip = q / scale;
    let fp = q % scale;
    let s = format!("{}{}.{:0width$}", if neg { "-" } else { "" }, ip, fp, width = digits as usize);
    s.parse::<f64>().unwrap_or(x)
}

/* ---------------------------------------------------------------- comparing */

pub struct Match {
    pub score: f64,
    pub shape: f64,
    pub tfidf: f64,
    pub bm25: f64,
}

pub fn score_pair(query: &str, doc: &str, s: &Stats) -> Match {
    let qs = abstract_text(query);
    let ds = abstract_text(doc);
    let shape = if !qs.is_empty() && qs == ds { 1.0 } else { 0.0 };
    let qt = toks(query);
    let dt = toks(doc);
    let c = cosine(&vector(&qt, s), &vector(&dt, s));
    let avg = if s.avgdl != 0.0 {
        s.avgdl
    } else if dt.is_empty() {
        1.0
    } else {
        dt.len() as f64
    };
    let bm = bm25(&qt, &dt, &s.df, s.n, avg);
    let bmn = if bm > 0.0 { bm / (bm + 2.0) } else { 0.0 };
    Match { score: to_fixed(SHAPE_WEIGHT * shape + TFIDF_WEIGHT * c + BM25_WEIGHT * bmn, 6), shape, tfidf: to_fixed(c, 6), bm25: to_fixed(bm, 6) }
}

pub fn similarity(a: &str, b: &str) -> f64 {
    let docs = vec![a.to_string(), b.to_string()];
    score_pair(a, b, &corpus_stats(&docs)).score
}

/// String.valueOf of a JSON value as Java's maps hold it: a whole double prints without its .0
fn java_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Null => "null".into(),
        Value::Number(n) => {
            let d = n.as_f64().unwrap_or(f64::NAN);
            if d == d.round() && d.abs() < 1e21 {
                format!("{}", d as i64)
            } else {
                javacompat::double_to_string(d)
            }
        }
        other => other.to_string(),
    }
}
fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) | Some(Value::Bool(false)) => false,
        Some(Value::String(s)) => !s.is_empty(),
        Some(Value::Number(n)) => n.as_f64().map_or(true, |d| d != 0.0 && !d.is_nan()),
        Some(_) => true,
    }
}
fn norm_text(c: &serde_json::Map<String, Value>) -> String {
    ["wrong", "fixed", "error"].iter().filter(|k| truthy(c.get(**k))).map(|k| java_str(&c[*k])).collect::<Vec<_>>().join("\n")
}

/// one ranked card: its place in the list the caller gave, and the match
pub struct Ranked {
    pub index: usize,
    pub m: Match,
}

/// the cards that look like the question, best first (above 0.05); a card counts when it has wrong, fixed or error
pub fn rank_cards(query: &str, cards: &[Value]) -> Vec<Ranked> {
    let mut eligible: Vec<(usize, String)> = Vec::new();
    for (i, c) in cards.iter().enumerate() {
        if let Value::Object(o) = c {
            if truthy(o.get("wrong")) || truthy(o.get("fixed")) || truthy(o.get("error")) {
                eligible.push((i, norm_text(o)));
            }
        }
    }
    let mut corpus = vec![query.to_string()];
    corpus.extend(eligible.iter().map(|(_, d)| d.clone()));
    let s = corpus_stats(&corpus);
    let mut out: Vec<Ranked> = eligible
        .iter()
        .filter_map(|(i, d)| {
            let m = score_pair(query, d, &s);
            if m.score > 0.05 {
                Some(Ranked { index: *i, m })
            } else {
                None
            }
        })
        .collect();
    out.sort_by(|a, b| javacompat::compare_f64(b.m.score, a.m.score));
    out
}

pub fn top_similar(query: &str, cards: &[Value], n: usize) -> Vec<Ranked> {
    let mut r = rank_cards(query, cards);
    let k = (if n == 0 { 3 } else { n }).max(1).min(r.len());
    r.truncate(k);
    r
}

/// a template mined from proven fixes of the same shape
pub struct Template {
    pub id: String,
    pub template: String,
    pub covered: Vec<Value>,
    pub confidence: f64,
}

/// proven fixes whose wrong and fixed text have the same shape, two or more, are one template
/// FNV-1a over a whole template: many begin alike (the page's meridian-struct.js has the same)
fn mark(t: &[u16]) -> u32 {
    t.iter().fold(0x811c_9dc5, |h: u32, &u| (h ^ u as u32).wrapping_mul(0x0100_0193))
}

pub fn mine_templates(cards: &[Value]) -> Vec<Template> {
    let mut order: Vec<String> = Vec::new();
    let mut groups: HashMap<String, Vec<Value>> = HashMap::new();
    for c in cards {
        let Value::Object(o) = c else { continue };
        let (Some(w), Some(f)) = (o.get("wrong"), o.get("fixed")) else { continue };
        if w.is_null() || f.is_null() || o.get("proven") != Some(&Value::Bool(true)) {
            continue;
        }
        let k = format!("{}=>{}", abstract_text(&java_str(w)), abstract_text(&java_str(f)));
        if !groups.contains_key(&k) {
            order.push(k.clone());
        }
        groups.entry(k).or_default().push(o.get("id").cloned().unwrap_or(Value::Null));
    }
    let keys: Vec<Tok> = order.iter().map(|k| units(k)).collect();
    let mut out = Vec::new();
    for ku in key_order(&keys) {
        let k = String::from_utf16_lossy(&ku);
        let ids = &groups[&k];
        if ids.len() < 2 {
            continue;
        }
        let head: Vec<u16> = ku.iter().take(32).copied().collect();
        let id: String = String::from_utf16_lossy(&head).chars().filter(|c| c.is_ascii_alphanumeric()).collect();
        out.push(Template { id: format!("tmpl-{id}-{:08x}", mark(&ku)), template: k, covered: ids.clone(), confidence: f64::min(0.95, 0.55 + 0.08 * ids.len() as f64) });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn res(name: &str) -> Value {
        let p = format!("{}/../../fixer/struct/src/test/resources/{}", env!("CARGO_MANIFEST_DIR"), name);
        serde_json::from_str(&std::fs::read_to_string(p).expect("golden file")).expect("json")
    }

    #[test]
    fn same_answers_as_the_golden_file() {
        let input = res("cases.json");
        let g = res("golden-struct.json");
        let cards: Vec<Value> = input["cards"].as_array().unwrap().clone();
        let proven: Vec<Value> = cards.iter().filter(|c| c.get("proven") == Some(&Value::Bool(true))).cloned().collect();
        let qs: Vec<String> = input["queries"].as_array().unwrap().iter().map(|q| q.as_str().unwrap().to_string()).collect();
        let ab = g["abstract"].as_array().unwrap();
        for (i, q) in qs.iter().enumerate() {
            assert_eq!(ab[i].as_str().unwrap(), abstract_text(q), "question {i} abstract: {q}");
            let want = g["rank"][i].as_array().unwrap();
            let got = rank_cards(q, &cards);
            assert_eq!(want.len(), got.len(), "question {i} count: {q}");
            for (j, w) in want.iter().enumerate() {
                let r = &got[j];
                assert_eq!(w[0], cards[r.index]["id"], "question {i} #{j}");
                assert_eq!(w[1].as_f64().unwrap(), r.m.score, "question {i} #{j} score");
                assert_eq!(w[2].as_f64().unwrap(), r.m.shape, "question {i} #{j} shape");
                assert_eq!(w[3].as_f64().unwrap(), r.m.tfidf, "question {i} #{j} tfidf");
                assert_eq!(w[4].as_f64().unwrap(), r.m.bm25, "question {i} #{j} bm25");
            }
            let ids: Vec<Value> = top_similar(q, &proven, 2).iter().map(|r| proven[r.index]["id"].clone()).collect();
            assert_eq!(g["top"][i].as_array().unwrap(), &ids, "question {i} top");
        }
        let sim = g["sim"].as_array().unwrap();
        let mut k = 0;
        let mut i = 0;
        while i + 1 < qs.len() {
            assert_eq!(sim[k].as_f64().unwrap(), similarity(&qs[i], &qs[i + 1]), "pair {k}");
            i += 2;
            k += 1;
        }
        for i in 0..120 {
            let w = cards[i].get("wrong").map(java_str).unwrap_or_default();
            let w = if cards[i].get("wrong").map_or(true, Value::is_null) { String::new() } else { w };
            assert_eq!(ab[qs.len() + i].as_str().unwrap(), abstract_text(&w), "card {i}");
        }
        let t = g["templates"].as_array().unwrap();
        let mt = mine_templates(&cards);
        assert_eq!(t.len(), mt.len());
        for (i, w) in t.iter().enumerate() {
            assert_eq!(w[0].as_str().unwrap(), mt[i].id);
            assert_eq!(w[1].as_str().unwrap(), mt[i].template);
            assert_eq!(w[2].as_array().unwrap(), &mt[i].covered);
            assert_eq!(w[3].as_f64().unwrap(), mt[i].confidence);
        }
    }

    #[test]
    fn to_fixed_rounds_the_exact_value_half_up() {
        assert_eq!(to_fixed(0.1234565, 6), 0.123456); // its exact binary value is just below the half: down, as BigDecimal
        assert_eq!(to_fixed(1.0000005, 6), 1.000001);
        assert_eq!(to_fixed(0.0, 6), 0.0);
        assert_eq!(to_fixed(2.5, 0), 3.0);
    }
}
