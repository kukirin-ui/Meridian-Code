//! library/mind Mind.query: Core's one search. SQLite runs the FTS5 MATCH built here (ORDER BY bm25(text_fts, 3.0, 1.0)
//! LIMIT plan.rows OFFSET plan.offset); rank() then weighs each candidate by trust and use exactly as Mind.query does.

use crate::text::tokens;
use crate::trust::{scope_note, scoped, Trust};
use javacompat::{clip_utf16, compare_f64, double_to_string, round_f64, string_hash, utf16_len};
use std::collections::HashSet;

/// Mind.MAX_LIMIT.
pub const MAX_LIMIT: i32 = 50;

/// Mind.round: three decimals, Math.round.
pub fn round(v: f64) -> f64 {
    round_f64(v * 1000.0) as f64 / 1000.0
}

/// Mind.ftsQuery: the words (longer than one unit, distinct, at most max), each quoted, joined by OR.
pub fn fts_query(toks: &[String], max: usize) -> String {
    let mut used: Vec<&String> = Vec::new();
    for t in toks {
        if utf16_len(t) > 1 && used.len() < max && !used.contains(&t) {
            used.push(t);
        }
    }
    used.iter().map(|t| format!("\"{}\"", t.replace('"', ""))).collect::<Vec<_>>().join(" OR ")
}

/// What Mind.query asks: q, limit (a number; else 10), offset, kinds (a list; else every kind), quarantined.
#[derive(Clone, Debug, Default)]
pub struct Query {
    pub q: String,
    pub limit: Option<f64>,
    pub offset: Option<f64>,
    pub kinds: Option<Vec<String>>,
    pub quarantined: bool,
}

/// The SQL's part: the MATCH text ("" asks nothing: no hits), how many rows and from where.
#[derive(Clone, Debug, PartialEq)]
pub struct Plan {
    pub match_text: String,
    pub limit: i32,
    pub rows: i64,
    pub offset: i32,
}

/// Mind.query's limits and MATCH text.
pub fn plan(q: &Query) -> Plan {
    let limit = javacompat::max_f64(1.0, javacompat::min_f64(MAX_LIMIT as f64, q.limit.unwrap_or(10.0))) as i32;
    let offset = javacompat::max_f64(0.0, q.offset.unwrap_or(0.0)) as i32;
    Plan { match_text: fts_query(&tokens(&q.q), 24), limit, rows: limit as i64 * 4, offset }
}

/// One row of the SQL: d.id, d.kind, d.title, f.text, d.trust, d.url, d.env, d.quarantine and -bm25 as s.
#[derive(Clone, Debug, Default)]
pub struct Candidate {
    pub id: Option<String>,
    pub kind: Option<String>,
    pub title: Option<String>,
    pub text: Option<String>,
    pub trust: Option<String>,
    pub url: Option<String>,
    pub env: Option<String>,
    pub quarantine: Option<String>,
    pub s: f64,
}

/// One hit, the fields Mind.query returns in its order.
#[derive(Clone, Debug, PartialEq)]
pub struct Hit {
    pub id: Option<String>,
    pub kind: Option<String>,
    pub title: Option<String>,
    pub text: String,
    pub trust: &'static str,
    pub stored: &'static str,
    pub scope: String,
    pub url: Option<String>,
    pub score: f64,
    pub why: String,
    pub quarantine: Option<String>,
}

fn java_str(v: &Option<String>) -> &str {
    v.as_deref().unwrap_or("null")
}

/// Mind.query after the SQL: kinds filter, one hit per record and passage, quarantined records only when asked,
/// score = bm25 x (1 + 0.15 x trust) x (0.5 + use), best first, at most plan.limit. use_mean is the arm mean of "use:"+id
/// (Mind.armMean: 0.5 when there is none); here is this phone's environment (Env.of).
pub fn rank(q: &Query, rows: &[Candidate], here: &str, mut use_mean: impl FnMut(&str) -> f64) -> Vec<Hit> {
    let p = plan(q);
    let mut hits: Vec<Hit> = Vec::new();
    if p.match_text.is_empty() {
        return hits;
    }
    let mut seen: HashSet<String> = HashSet::new();
    for r in rows {
        if let Some(k) = &q.kinds {
            if !r.kind.as_ref().is_some_and(|x| k.contains(x)) {
                continue;
            }
        }
        if !seen.insert(format!("{}|{}", java_str(&r.id), string_hash(java_str(&r.text)))) {
            continue;
        }
        let quarantine = r.quarantine.as_deref().unwrap_or("");
        if !q.quarantined && !quarantine.is_empty() {
            continue;
        }
        let stored = Trust::of(r.trust.as_deref());
        let env = r.env.as_deref().unwrap_or("");
        let t = scoped(stored, Some(env), Some(here));
        let note = scope_note(stored, Some(env), Some(here));
        let bm = r.s;
        let use_ = use_mean(&format!("use:{}", java_str(&r.id)));
        let score = bm * (1.0 + 0.15 * t.ordinal() as f64) * (0.5 + use_);
        let why = format!(
            "bm25 {} \u{b7} trust {}{} \u{b7} use {}",
            double_to_string(round(bm)),
            t.name(),
            if note.is_empty() { String::new() } else { format!(" ({note})") },
            double_to_string(round(use_))
        );
        hits.push(Hit {
            id: r.id.clone(),
            kind: r.kind.clone(),
            title: r.title.clone(),
            text: clip_utf16(java_str(&r.text), 1200).to_string(),
            trust: t.name(),
            stored: stored.name(),
            scope: note,
            url: r.url.clone(),
            score: round(score),
            why,
            quarantine: if quarantine.is_empty() { None } else { Some(quarantine.to_string()) },
        });
    }
    hits.sort_by(|a, b| compare_f64(b.score, a.score));
    hits.truncate(p.limit as usize);
    hits
}

/// FixLibrary.hits' score of a library row on the Mind's scale: bm25 x trust x use, and a little for how often it was seen.
pub fn fix_hit_score(bm: f64, shown_trust: &str, use_: f64, count: i64) -> f64 {
    round(bm * (1.0 + 0.15 * Trust::of(Some(shown_trust)).ordinal() as f64) * (0.5 + use_) * (1.0 + 0.05 * (1.0 + count as f64).ln()))
}
