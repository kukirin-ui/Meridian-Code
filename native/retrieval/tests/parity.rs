//! The Retrieval Engine against the Java it replaces (vectors from native/parity/gen.sh).
mod common;
use common::*;
use retrieval::{card_search, mind, text, trust};
use serde_json::{json, Value};

#[test]
fn words_and_match_text_match_java() {
    let mut t = Tally::default();
    for c in vectors()["text"].as_array().unwrap() {
        let st = c["s"].as_str().unwrap();
        let toks = text::tokens(st);
        t.check("Text.tokens", json!(toks) == c["tokens"], || format!("{st:?}: {toks:?} vs {}", c["tokens"]));
        let terms = card_search::terms(st);
        t.check("CardSearch.terms", json!(terms) == c["terms"], || format!("{st:?}: {terms:?} vs {}", c["terms"]));
        t.check("CardSearch.match", card_search::match_text(&terms) == c["match"].as_str().unwrap(), || st.to_string());
        t.check("Mind.ftsQuery 12", mind::fts_query(&toks, 12) == c["fts12"].as_str().unwrap(), || st.to_string());
        t.check("Mind.ftsQuery 24", mind::fts_query(&toks, 24) == c["fts24"].as_str().unwrap(), || st.to_string());
        t.check("Text.simhash", json!(text::simhash(&toks)) == c["simhash"], || st.to_string());
        t.check("String.hashCode", json!(javacompat::string_hash(st)) == c["hash"], || st.to_string());
    }
    t.done("text");
}

#[test]
fn card_score_matches_java() {
    let mut t = Tally::default();
    for c in vectors()["score"].as_array().unwrap() {
        let got = card_search::score(
            &strs(&c["terms"]),
            c["sig"].as_str().unwrap(),
            c["etext"].as_str().unwrap(),
            c["file"].as_str().unwrap(),
            c["code"].as_str().unwrap(),
            f64b(&c["count"]),
        );
        t.check("CardSearch.score", got.to_bits() == f64b(&c["score"]).to_bits(), || format!("{got} vs {} for {c}", f64b(&c["score"])));
    }
    t.done("card score");
}

#[test]
fn trust_rules_match_java() {
    let mut t = Tally::default();
    for c in vectors()["trust"].as_array().unwrap() {
        match c["kind"].as_str().unwrap() {
            "after" => {
                let r = trust::Trust::of(s(&c["label"])).after(s(&c["evidence"]));
                t.check("Trust.after", r.name() == c["result"], || c.to_string());
            }
            "env" => {
                let tr = trust::Trust::of(s(&c["label"]));
                t.check("Env.scoped", trust::scoped(tr, s(&c["recordEnv"]), s(&c["now"])).name() == c["scoped"], || c.to_string());
                t.check("Env.scopeNote", trust::scope_note(tr, s(&c["recordEnv"]), s(&c["now"])) == c["note"].as_str().unwrap(), || c.to_string());
            }
            "shown" => {
                let r = trust::shown_trust(s(&c["card"]), c["k"].as_str().unwrap(), c["tier"].as_str().unwrap(), c["source"].as_str().unwrap());
                t.check("CardKnowledge.shownTrust", r == c["result"].as_str().unwrap(), || format!("{r} {c}"));
            }
            "outcome" => {
                let r = trust::after_outcome(
                    trust::Trust::of(s(&c["label"])),
                    f64b(&c["reward"]),
                    c["evidence"].as_bool().unwrap(),
                    c["scope"].as_str().unwrap(),
                    c["otherApp"].as_bool().unwrap(),
                );
                t.check("Mind.afterOutcome", r.name() == c["result"], || c.to_string());
            }
            _ => {
                let r = mind::round(f64b(&c["v"]));
                t.check("Mind.round", r.to_bits() == f64b(&c["result"]).to_bits(), || c.to_string());
                t.check("Double.toString", javacompat::double_to_string(r) == c["text"].as_str().unwrap(), || {
                    format!("{} vs {}", javacompat::double_to_string(r), c["text"])
                });
            }
        }
    }
    t.done("trust");
}

fn opt(v: &Value) -> Option<String> {
    v.as_str().map(str::to_string)
}

#[test]
fn mind_query_ranking_matches_java() {
    let mut t = Tally::default();
    for c in vectors()["mind"].as_array().unwrap() {
        let input = &c["in"];
        let q = mind::Query {
            q: input["q"].as_str().unwrap().into(),
            limit: input["limit"].as_i64().map(|v| v as f64),
            offset: None,
            kinds: input.get("kinds").map(strs),
            quarantined: input.get("quarantined") == Some(&json!(true)),
        };
        let rows: Vec<mind::Candidate> = c["rows"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| mind::Candidate {
                id: opt(&r["id"]),
                kind: opt(&r["kind"]),
                title: opt(&r["title"]),
                text: opt(&r["text"]),
                trust: opt(&r["trust"]),
                url: opt(&r["url"]),
                env: opt(&r["env"]),
                quarantine: opt(&r["quarantine"]),
                s: f64b(&r["s"]),
            })
            .collect();
        let arms = c["arms"].as_object().unwrap();
        let hits = mind::rank(&q, &rows, c["here"].as_str().unwrap(), |k| {
            arms.get(k).map_or(0.5, |a| {
                let (x, y) = (f64b(&a[0]), f64b(&a[1]));
                x / (x + y)
            })
        });
        let got: Vec<Value> = hits.iter().map(|h| {
            let mut o = json!({"id": h.id, "kind": h.kind, "title": h.title, "text": h.text, "trust": h.trust, "stored": h.stored, "scope": h.scope, "url": h.url, "score": h.score.to_bits() as i64, "why": h.why});
            if let Some(qq) = &h.quarantine { o["quarantine"] = json!(qq); }
            o
        }).collect();
        let want = &c["result"]["hits"];
        t.check("Mind.query", &Value::Array(got.clone()) == want, || format!("{} vs {}", Value::Array(got), want));
    }
    t.done("mind.query");
}
