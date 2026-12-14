//! library/card-search CardSearch: the query's words (no FTS syntax can come from the user), the FTS4 MATCH text and the
//! score that ranks hits; and the order library/fixes FixLibrary.search puts scored cards in.

use crate::text::utf16_runs;
use javacompat::compare_f64;

/// CardSearch.MAX_Q and MAX_TERMS.
pub const MAX_Q: usize = 500;
pub const MAX_TERMS: usize = 12;

/// CardSearch.terms: letters and digits only, lower case, at least two units long, distinct, at most MAX_TERMS.
pub fn terms(q: &str) -> Vec<String> {
    let s = javacompat::clip_utf16(q, MAX_Q);
    let mut out: Vec<String> = Vec::new();
    utf16_runs(s, |w, units| {
        if units >= 2 && out.len() < MAX_TERMS && !out.contains(&w) {
            out.push(w);
        }
    });
    out
}

/// CardSearch.match: any of the words, each as a prefix.
pub fn match_text(terms: &[String]) -> String {
    terms.iter().map(|t| format!("{t}*")).collect::<Vec<_>>().join(" OR ")
}

fn words(s: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    utf16_runs(s, |w, units| {
        if units > 0 && !out.contains(&w) {
            out.push(w);
        }
    });
    out
}
fn has(ws: &[String], t: &str) -> bool {
    ws.iter().any(|w| w.starts_with(t))
}

/// CardSearch.score: the share of query words the card holds counts most (signature 3, error text 2, file 1.5, code 1);
/// a fix found more often wins a tie.
pub fn score(terms: &[String], sig: &str, etext: &str, file: &str, code: &str, count: f64) -> f64 {
    if terms.is_empty() {
        return (1.0 + count).ln();
    }
    let (ws, we, wf, wc) = (words(sig), words(etext), words(file), words(code));
    let mut s = 0.0;
    let mut hit = 0i32;
    for t in terms {
        let best = if has(&ws, t) {
            3.0
        } else if has(&we, t) {
            2.0
        } else if has(&wf, t) {
            1.5
        } else if has(&wc, t) {
            1.0
        } else {
            0.0
        };
        if best > 0.0 {
            hit += 1;
        }
        s += best;
    }
    let n = terms.len() as f64;
    10.0 * hit as f64 / n + s / n + 0.1 * (1.0 + count).ln()
}

/// One scored card of FixLibrary.search: score, confirmations (count) and when it was made (at).
#[derive(Clone, Debug, PartialEq)]
pub struct Scored {
    pub score: f64,
    pub count: i64,
    pub at: f64,
}

/// FixLibrary.search's order over scored rows: relevance, then confirmations, then the newest; stable like List.sort.
/// idx holds row indexes and is sorted in place.
pub fn order_indexes(rows: &[Scored], idx: &mut [usize]) {
    idx.sort_by(|&a, &b| {
        let (x, y) = (&rows[a], &rows[b]);
        compare_f64(y.score, x.score).then_with(|| y.count.cmp(&x.count)).then_with(|| compare_f64(y.at, x.at))
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn queries_carry_no_search_syntax() {
        let t = terms("NameError: \"x\" OR (y*) NEAR -- \u{107}");
        assert_eq!(t, vec!["nameerror", "or", "near"]);
        assert_eq!(match_text(&t), "nameerror* OR or* OR near*");
        assert!(terms("").is_empty());
    }
    #[test]
    fn a_signature_hit_outranks_a_code_hit() {
        let t = terms("segmentation fault");
        let sig = score(&t, "Segmentation fault (core dumped)", "", "a.c", "int *p = 0;", 1.0);
        let code = score(&t, "undefined reference", "", "a.c", "// segmentation fault here", 1.0);
        let half = score(&t, "segmentation error", "", "a.c", "", 50.0);
        assert!(sig > code && sig > half);
        assert!(score(&t, "x", "", "", "", 1.0) <= 0.5);
    }
    #[test]
    fn order_breaks_ties_by_count_then_newest() {
        let h = vec![
            Scored { score: 1.0, count: 1, at: 5.0 },
            Scored { score: 2.0, count: 0, at: 0.0 },
            Scored { score: 1.0, count: 3, at: 1.0 },
            Scored { score: 1.0, count: 1, at: 9.0 },
        ];
        let mut idx: Vec<usize> = (0..h.len()).collect();
        order_indexes(&h, &mut idx);
        assert_eq!(idx, vec![1, 2, 3, 0]);
    }
}
