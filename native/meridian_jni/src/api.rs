//! The JSON API behind the JNI entry points, plain Rust so it is tested without a JVM.
//!
//! Floats travel as JSON numbers: a Java float widened to double and back is the same float, so nothing is lost.

use crate::Error;
use javacompat::JavaRandom;
use learning::bandit::{mind_rank, mind_update, StoredArm};
use learning::state;
use learning::voice::{Config, Decision, Frame, Learner, SessionSummary, TurnSummary};
use retrieval::{card_search, mind};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{LazyLock, Mutex};

static LEARNERS: LazyLock<Mutex<HashMap<i64, Learner>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
static NEXT: AtomicI64 = AtomicI64::new(1);

/// rules mined from one set of cards, kept until the cards change (mining is the costly part; applying is cheap)
type Mined = Option<(u64, usize, Vec<learning::unify::Rule>)>;
static MINED: LazyLock<Mutex<Mined>> = LazyLock::new(|| Mutex::new(None));
fn mined(cards: &[Value], max: usize) -> Vec<learning::unify::Rule> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    serde_json::to_string(cards).unwrap_or_default().hash(&mut h);
    let key = h.finish();
    let mut g = MINED.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((k, m, r)) = g.as_ref() {
        if *k == key && *m == max {
            return r.clone();
        }
    }
    let r = learning::unify::mine_rules(cards, max);
    *g = Some((key, max, r.clone()));
    r
}

fn bad(m: impl Into<String>) -> Error {
    Error::Input(m.into())
}
fn obj(s: &str) -> Result<Map<String, Value>, Error> {
    if s.trim().is_empty() {
        return Ok(Map::new());
    }
    match serde_json::from_str::<Value>(s) {
        Ok(Value::Object(o)) => Ok(o),
        Ok(_) => Err(bad("arguments must be a JSON object")),
        Err(e) => Err(bad(format!("arguments are not JSON: {e}"))),
    }
}
fn f(o: &Map<String, Value>, k: &str) -> Result<f64, Error> {
    o.get(k).and_then(Value::as_f64).ok_or_else(|| bad(format!("{k}: a number is required")))
}
fn of(o: &Map<String, Value>, k: &str) -> Option<f32> {
    o.get(k).and_then(Value::as_f64).map(|v| v as f32)
}
fn i(o: &Map<String, Value>, k: &str) -> Result<i64, Error> {
    o.get(k).and_then(Value::as_i64).ok_or_else(|| bad(format!("{k}: a whole number is required")))
}
fn st<'a>(o: &'a Map<String, Value>, k: &str) -> Option<&'a str> {
    o.get(k).and_then(Value::as_str)
}
fn strs(o: &Map<String, Value>, k: &str) -> Vec<String> {
    o.get(k).and_then(Value::as_array).map(|a| a.iter().map(java_value_of).collect()).unwrap_or_default()
}
/// String.valueOf of a JSON value as Java's maps hold it (Long, Double, Boolean, String, null).
fn java_value_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => "null".into(),
        Value::Number(n) => n.as_i64().map(|x| x.to_string()).unwrap_or_else(|| javacompat::double_to_string(n.as_f64().unwrap_or(f64::NAN))),
        other => other.to_string(),
    }
}

fn config(o: &Map<String, Value>) -> Result<Config, Error> {
    let d = Config::default();
    Ok(Config {
        min_turns: o.get("minTurns").and_then(Value::as_i64).map_or(d.min_turns, |v| v as i32),
        min_sessions: o.get("minSessions").and_then(Value::as_i64).map_or(d.min_sessions, |v| v as i32),
        min_voiced_min: of(o, "minVoicedMin").unwrap_or(d.min_voiced_min),
        min_agreement: of(o, "minAgreement").unwrap_or(d.min_agreement),
        keep_sessions: o.get("keepSessions").and_then(Value::as_i64).map_or(d.keep_sessions, |v| v as i32),
    })
}

pub fn learner_open(config_json: &str, state_json: &str) -> Result<i64, Error> {
    let mut l = Learner::new(config(&obj(config_json)?)?);
    if !state_json.trim().is_empty() {
        state::load(&mut l, state_json).map_err(bad)?;
    }
    let h = NEXT.fetch_add(1, Ordering::Relaxed);
    LEARNERS.lock().map_err(|_| Error::Bridge("learner registry poisoned".into()))?.insert(h, l);
    Ok(h)
}

pub fn learner_close(handle: i64) -> Result<(), Error> {
    LEARNERS
        .lock()
        .map_err(|_| Error::Bridge("learner registry poisoned".into()))?
        .remove(&handle)
        .map(|_| ())
        .ok_or_else(|| bad(format!("no learner {handle}")))
}

fn turn(o: &Map<String, Value>) -> Result<TurnSummary, Error> {
    Ok(TurnSummary {
        at_ms: i(o, "atMs")?,
        ms: i(o, "ms")? as i32,
        voiced_ratio: f(o, "voicedRatio")? as f32,
        pitch_st: of(o, "pitchSt"),
        pitch_range_st: of(o, "pitchRangeSt"),
        level_db: f(o, "levelDb")? as f32,
        snr_db: f(o, "snrDb")? as f32,
        clipped: f(o, "clipped")? as f32,
        syllables_per_s: of(o, "syllablesPerS"),
        centroid_hz: of(o, "centroidHz"),
        pauses_ms: o.get("pausesMs").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_i64).map(|v| v as i32).collect()).unwrap_or_default(),
        decision: st(o, "decision").and_then(Decision::of).ok_or_else(|| bad("decision: ACCEPT, HOLD or REJECT"))?,
        reasons: strs(o, "reasons"),
    })
}
fn num(v: f32) -> Value {
    if v.is_finite() {
        json!(v as f64)
    } else {
        Value::Null
    }
}
fn opt(v: Option<f32>) -> Value {
    v.map_or(Value::Null, num)
}
fn turn_json(t: &TurnSummary) -> Value {
    json!({"atMs": t.at_ms, "ms": t.ms, "voicedRatio": num(t.voiced_ratio), "pitchSt": opt(t.pitch_st), "pitchRangeSt": opt(t.pitch_range_st), "levelDb": num(t.level_db),
        "snrDb": num(t.snr_db), "clipped": num(t.clipped), "syllablesPerS": opt(t.syllables_per_s), "centroidHz": opt(t.centroid_hz), "pausesMs": t.pauses_ms, "decision": t.decision.name(), "reasons": t.reasons})
}
fn session_json(s: &SessionSummary) -> Value {
    let mut fe = Map::new();
    for (k, v) in &s.features {
        fe.insert(k.name().into(), json!({"median": num(v.median), "mad": num(v.mad), "n": v.n, "confidence": num(v.confidence)}));
    }
    json!({"atMs": s.at_ms, "turns": s.turns, "voicedMin": num(s.voiced_min), "features": fe})
}

/// One call on a learner. ops: observe {turn} -> {decision}; finishSession {atMs} -> {session|null};
/// proposals -> {proposals: [{key, value, current, why}]}; approve {key, value, atMs} -> {revision}; rollback {to, atMs} -> {ok};
/// reset {atMs} -> {revision}; status -> {revision, pending, ledger, applied}; profile -> {profile, revisions};
/// ledger {last} -> {ledger}; state -> AuralisStore's state.json.
pub fn learner_call(handle: i64, op: &str, args: &str) -> Result<String, Error> {
    let a = obj(args)?;
    let mut reg = LEARNERS.lock().map_err(|_| Error::Bridge("learner registry poisoned".into()))?;
    let l = reg.get_mut(&handle).ok_or_else(|| bad(format!("no learner {handle}")))?;
    let applied = |l: &Learner| Value::Object(l.profile().applied.iter().map(|(k, v)| (k.clone(), json!(v))).collect());
    let out = match op {
        "observe" => {
            let t = turn(a.get("turn").and_then(Value::as_object).ok_or_else(|| bad("turn: an object is required"))?)?;
            json!({"decision": l.observe(t).name()})
        }
        "finishSession" => json!({"session": l.finish_session(i(&a, "atMs")?).as_ref().map_or(Value::Null, session_json)}),
        "proposals" => {
            json!({"proposals": l.proposals().iter().map(|p| json!({"key": p.key, "value": p.value, "current": l.profile().applied(&p.key), "why": p.why})).collect::<Vec<_>>()})
        }
        "approve" => {
            l.approve(st(&a, "key").ok_or_else(|| bad("key is required"))?, i(&a, "value")? as i32, i(&a, "atMs")?);
            json!({"revision": l.profile().revision})
        }
        "rollback" => json!({"ok": l.rollback(i(&a, "to")? as i32, i(&a, "atMs")?)}),
        "reset" => {
            l.reset(i(&a, "atMs")?);
            json!({"revision": l.profile().revision})
        }
        "status" => json!({"revision": l.profile().revision, "pending": l.pending_turns(), "ledger": l.ledger.len(), "applied": applied(l)}),
        "profile" => {
            json!({"profile": state::profile_json(l.profile()).map_err(Error::Bridge)?, "revisions": l.history.iter().map(|p| p.revision).collect::<Vec<_>>()})
        }
        "ledger" => {
            let last = a.get("last").and_then(Value::as_i64).unwrap_or(100).clamp(1, 500) as usize;
            let led = &l.ledger[l.ledger.len().saturating_sub(last)..];
            json!({"ledger": led.iter().map(|e| json!({"at": e.at_ms, "type": e.kind, "detail": e.detail, "revision": e.revision})).collect::<Vec<_>>()})
        }
        "state" => return state::save(l).map_err(Error::Bridge),
        _ => return Err(bad(format!("unknown learner op {op}"))),
    };
    Ok(out.to_string())
}

fn stored(v: Option<&Value>) -> Option<StoredArm> {
    let o = v?.as_object()?;
    Some(StoredArm { alpha: o.get("alpha")?.as_f64()?, beta: o.get("beta")?.as_f64()?, n: o.get("n").and_then(Value::as_i64).unwrap_or(0) })
}

/// A stateless call. ops:
/// summarise {startMs, endMs, frames: [{atMs, rms, clipped, pitchHz, pitchConf, centroidHz}], pausesMs, floor, echo, routeChanged};
/// cardQuery {q} -> {terms, match}; cardRank {terms, rows: [{sig, etext, file, code, count, at}]} -> {order} (row indexes, best first);
/// queryPlan {q, limit?, offset?} -> {match, limit, rows, offset}; rankHits {query, rows, here, use: {id: mean}} -> {ok, hits};
/// mindRank {learner?, caller, actions, ctx?, prior?, arms: {key: {alpha, beta, n}}, seed} -> {ok, ranked};
/// armUpdate {arm?: {alpha, beta, n}, reward} -> {alpha, beta, n, mean}.
pub fn call(op: &str, args: &str) -> Result<String, Error> {
    let a = obj(args)?;
    let out = match op {
        /* structural retrieval over proven fixes (retrieval::structural, the Fixer's struct): cards travel once, the
        answer names each by its place in the list */
        "structRank" | "structTop" => {
            let q = st(&a, "query").unwrap_or("");
            let cards: Vec<Value> = a.get("cards").and_then(Value::as_array).cloned().unwrap_or_default();
            let r = if op == "structTop" {
                retrieval::structural::top_similar(q, &cards, a.get("n").and_then(Value::as_u64).unwrap_or(3) as usize)
            } else {
                retrieval::structural::rank_cards(q, &cards)
            };
            let list: Vec<Value> =
                r.iter().map(|x| json!({"i": x.index, "score": x.m.score, "shape": x.m.shape, "tfidf": x.m.tfidf, "bm25": x.m.bm25})).collect();
            json!({"ok": true, "ranked": list})
        }
        "structMine" => {
            let cards: Vec<Value> = a.get("cards").and_then(Value::as_array).cloned().unwrap_or_default();
            let list: Vec<Value> = retrieval::structural::mine_templates(&cards)
                .into_iter()
                .map(|t| json!({"id": t.id, "template": t.template, "covered": t.covered, "confidence": t.confidence}))
                .collect();
            json!({"ok": true, "templates": list})
        }
        /* anti-unification over proven fixes (learning::unify, kernel/unify): rules with holes, held by the regression
        guard over every proven line; mined once per set of cards (cached), then applied to the program's lines */
        "unifyRules" => {
            let cards: Vec<Value> = a.get("cards").and_then(Value::as_array).cloned().unwrap_or_default();
            let max = a.get("max").and_then(Value::as_u64).unwrap_or(50) as usize;
            let rules = mined(&cards, max);
            json!({"ok": true, "rules": rules.iter().map(learning::unify::rule_json).collect::<Vec<_>>()})
        }
        "unifyFix" => {
            let cards: Vec<Value> = a.get("cards").and_then(Value::as_array).cloned().unwrap_or_default();
            let rules = mined(&cards, 50);
            let lang = st(&a, "lang").unwrap_or("");
            let files: Vec<(String, Vec<String>)> = a
                .get("files")
                .and_then(Value::as_array)
                .map(|fs| {
                    fs.iter()
                        .filter_map(|f| {
                            let p = f.get("path")?.as_str()?.to_string();
                            let t = f.get("text").or_else(|| f.get("broken")).and_then(Value::as_str).unwrap_or("");
                            Some((p, t.split('\n').map(str::to_string).collect()))
                        })
                        .collect()
                })
                .unwrap_or_default();
            let max = a.get("max").and_then(Value::as_u64).unwrap_or(8) as usize;
            let edits: Vec<Value> = learning::unify::apply_rules(&rules, lang, &files, max)
                .into_iter()
                .map(|mut e| {
                    let ri = e.get("rule").and_then(Value::as_u64).unwrap_or(0) as usize;
                    e.insert("rule".into(), learning::unify::rule_json(&rules[ri]));
                    Value::Object(e)
                })
                .collect();
            json!({"ok": true, "edits": edits, "rules": rules.len()})
        }
        "weigh" => {
            let text = st(&a, "text").unwrap_or("");
            let yes = |k: &str| a.get(k).and_then(Value::as_bool).unwrap_or(false);
            let w = learning::difficulty::weigh(text, yes("files"), yes("images"));
            let judged: Vec<_> = a
                .get("judged")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(|r| {
                    Some(learning::difficulty::Judged {
                        text: r.get("text")?.as_str()?.into(),
                        model: r.get("model")?.as_str()?.into(),
                        passed: r.get("pass")?.as_bool()?,
                    })
                })
                .collect();
            let past: Vec<Value> = learning::difficulty::past(text, &judged)
                .into_iter()
                .map(|r| json!({"model": r.model, "seen": r.seen, "passed": r.passed, "close": r.close}))
                .collect();
            json!({"ok": true, "need": w.need, "points": w.points, "why": w.why, "past": past})
        }
        "judge" => {
            let need = a.get("need").and_then(Value::as_u64).unwrap_or(0).min(4) as u8;
            let called = a.get("called").and_then(Value::as_bool).unwrap_or(false);
            let why = learning::answer::weak(st(&a, "question").unwrap_or(""), st(&a, "reply").unwrap_or(""), need, called);
            json!({"ok": true, "weak": why.is_some(), "why": why.unwrap_or("")})
        }
        "tune" => tune::answer(&a).map_err(bad)?,
        /* who may use the tools from outside (native/gate, peer/online) */
        "gate" => gate::answer(&Value::Object(a)).map_err(bad)?,
        "structSimilarity" => json!({"ok": true, "score": retrieval::structural::similarity(st(&a, "a").unwrap_or(""), st(&a, "b").unwrap_or(""))}),
        "summarise" => {
            let frames: Vec<Frame> = a
                .get("frames")
                .and_then(Value::as_array)
                .map(|fs| {
                    fs.iter()
                        .filter_map(Value::as_object)
                        .map(|x| Frame {
                            at_ms: x.get("atMs").and_then(Value::as_i64).unwrap_or(0),
                            rms: of(x, "rms").unwrap_or(0.0),
                            clipped: of(x, "clipped").unwrap_or(0.0),
                            pitch_hz: of(x, "pitchHz"),
                            pitch_conf: of(x, "pitchConf").unwrap_or(0.0),
                            centroid_hz: of(x, "centroidHz"),
                        })
                        .collect()
                })
                .unwrap_or_default();
            let pauses: Vec<i32> =
                a.get("pausesMs").and_then(Value::as_array).map(|p| p.iter().filter_map(Value::as_i64).map(|v| v as i32).collect()).unwrap_or_default();
            let t = learning::voice::summarise(
                i(&a, "startMs")?,
                i(&a, "endMs")?,
                &frames,
                &pauses,
                f(&a, "floor")? as f32,
                a.get("echo") == Some(&Value::Bool(true)),
                a.get("routeChanged") == Some(&Value::Bool(true)),
            );
            turn_json(&t)
        }
        "cardQuery" => {
            let terms = card_search::terms(st(&a, "q").unwrap_or(""));
            json!({"match": card_search::match_text(&terms), "terms": terms})
        }
        "cardRank" => {
            let terms = strs(&a, "terms");
            let rows = a.get("rows").and_then(Value::as_array).ok_or_else(|| bad("rows: a list is required"))?;
            let mut scored = Vec::with_capacity(rows.len());
            for r in rows {
                let r = r.as_object().ok_or_else(|| bad("a row is not an object"))?;
                let s = |k: &str| r.get(k).and_then(Value::as_str).unwrap_or("");
                let count = r.get("count").and_then(Value::as_i64).unwrap_or(0);
                let at = r.get("at").and_then(Value::as_f64).unwrap_or(0.0);
                scored.push(card_search::Scored { score: card_search::score(&terms, s("sig"), s("etext"), s("file"), s("code"), count as f64), count, at });
            }
            let mut idx: Vec<usize> = (0..scored.len()).collect();
            card_search::order_indexes(&scored, &mut idx);
            json!({"order": idx})
        }
        "queryPlan" | "rankHits" => {
            let qo = if op == "queryPlan" {
                a.clone()
            } else {
                a.get("query").and_then(Value::as_object).cloned().ok_or_else(|| bad("query: an object is required"))?
            };
            let q = mind::Query {
                q: qo.get("q").map(java_value_of).unwrap_or_default(),
                limit: qo.get("limit").and_then(Value::as_f64),
                offset: qo.get("offset").and_then(Value::as_f64),
                kinds: qo.get("kinds").and_then(Value::as_array).map(|k| k.iter().map(java_value_of).collect()),
                quarantined: qo.get("quarantined") == Some(&Value::Bool(true)),
            };
            if op == "queryPlan" {
                let p = mind::plan(&q);
                json!({"match": p.match_text, "limit": p.limit, "rows": p.rows, "offset": p.offset})
            } else {
                let s = |r: &Map<String, Value>, k: &str| r.get(k).and_then(Value::as_str).map(str::to_string);
                let rows: Vec<mind::Candidate> = a
                    .get("rows")
                    .and_then(Value::as_array)
                    .map(|rs| {
                        rs.iter()
                            .filter_map(Value::as_object)
                            .map(|r| mind::Candidate {
                                id: s(r, "id"),
                                kind: s(r, "kind"),
                                title: s(r, "title"),
                                text: s(r, "text"),
                                trust: s(r, "trust"),
                                url: s(r, "url"),
                                env: s(r, "env"),
                                quarantine: s(r, "quarantine"),
                                s: r.get("s").and_then(Value::as_f64).unwrap_or(0.0),
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let uses = a.get("use").and_then(Value::as_object).cloned().unwrap_or_default();
                let hits = mind::rank(&q, &rows, st(&a, "here").unwrap_or(""), |k| {
                    uses.get(k.strip_prefix("use:").unwrap_or(k)).and_then(Value::as_f64).unwrap_or(0.5)
                });
                let hits: Vec<Value> = hits
                    .iter()
                    .map(|h| {
                        let mut o = json!({"id": h.id, "kind": h.kind, "title": h.title, "text": h.text, "trust": h.trust, "stored": h.stored, "scope": h.scope, "url": h.url, "score": h.score, "why": h.why});
                        if let Some(qq) = &h.quarantine {
                            o["quarantine"] = json!(qq);
                        }
                        o
                    })
                    .collect();
                json!({"ok": true, "hits": hits})
            }
        }
        "mindRank" => {
            let caller = st(&a, "caller").ok_or_else(|| bad("caller is required"))?;
            let actions =
                a.get("actions").and_then(Value::as_array).ok_or_else(|| bad("actions: 1 to 32 names"))?.iter().map(java_value_of).collect::<Vec<_>>();
            let prior = match a.get("prior").and_then(Value::as_array) {
                Some(p) if p.len() == 2 => {
                    Some((p[0].as_f64().ok_or_else(|| bad("prior: two numbers"))?, p[1].as_f64().ok_or_else(|| bad("prior: two numbers"))?))
                }
                _ => None,
            };
            let arms = a.get("arms").and_then(Value::as_object).cloned().unwrap_or_default();
            let mut rnd = JavaRandom::new(i(&a, "seed")?);
            let learner = a.get("learner").map(java_value_of);
            let ctx = a.get("ctx").map(java_value_of);
            let r = mind_rank(learner.as_deref(), caller, &actions, ctx.as_deref(), prior, |k| stored(arms.get(k)), &mut rnd).map_err(bad)?;
            json!({"ok": true, "ranked": r.iter().map(|x| json!({"action": x.action, "p": x.p, "mean": x.mean, "n": x.n})).collect::<Vec<_>>()})
        }
        "armUpdate" => {
            let (s, mean) = mind_update(stored(a.get("arm")), f(&a, "reward")?);
            json!({"alpha": s.alpha, "beta": s.beta, "n": s.n, "mean": mean})
        }
        _ => return Err(bad(format!("unknown op {op}"))),
    };
    Ok(out.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn learner_lifecycle_and_errors() {
        let h = learner_open("{}", "").unwrap();
        let t = r#"{"turn":{"atMs":1,"ms":2000,"voicedRatio":0.5,"levelDb":-30,"snrDb":20,"clipped":0,"pausesMs":[300],"decision":"ACCEPT","reasons":[]}}"#;
        assert_eq!(learner_call(h, "observe", t).unwrap(), r#"{"decision":"ACCEPT"}"#);
        assert_eq!(learner_call(h, "status", "").unwrap(), r#"{"revision":0,"pending":1,"ledger":1,"applied":{}}"#);
        learner_call(h, "approve", r#"{"key":"riseDb","value":9,"atMs":2}"#).unwrap();
        assert_eq!(learner_call(h, "profile", "").unwrap(), r#"{"profile":{"revision":1,"identity":{},"applied":{"riseDb":9},"sessions":[]},"revisions":[0]}"#);
        assert!(learner_call(h, "ledger", r#"{"last":1}"#).unwrap().contains("PARAMETER_APPLIED"));
        let saved = learner_call(h, "state", "").unwrap();
        let h2 = learner_open("", &saved).unwrap();
        assert_eq!(learner_call(h2, "state", "").unwrap(), saved);
        assert!(matches!(learner_call(h, "nope", ""), Err(Error::Input(_))));
        assert!(matches!(learner_call(h, "observe", "[1]"), Err(Error::Input(_))));
        learner_close(h).unwrap();
        learner_close(h2).unwrap();
        assert!(matches!(learner_close(h), Err(Error::Input(_))));
        assert!(matches!(learner_open("", "{\"x\":1}"), Err(Error::Input(_))));
    }
    #[test]
    fn unify_ops() {
        let cards = r#"[{"id":"a","lang":"python","proven":true,"wrong":"print total","fixed":"print(total)"},{"id":"b","lang":"python","proven":true,"wrong":"print name","fixed":"print(name)"}]"#;
        let r: Value = serde_json::from_str(&call("unifyRules", &format!(r#"{{"cards":{cards}}}"#)).unwrap()).unwrap();
        assert_eq!(r["rules"].as_array().unwrap().len(), 1);
        assert_eq!(r["rules"][0]["fixed"], "print(\u{2047})");
        let f: Value = serde_json::from_str(
            &call("unifyFix", &format!(r#"{{"cards":{cards},"lang":"python","files":[{{"path":"m.py","text":"x = 2\n    print x"}}]}}"#)).unwrap(),
        )
        .unwrap();
        assert_eq!(f["edits"][0]["line"], 2);
        assert_eq!(f["edits"][0]["text"], "    print(x)");
        assert_eq!(f["edits"][0]["rule"]["support"], json!(["a", "b"]));
    }
    #[test]
    fn stateless_calls() {
        assert_eq!(call("cardQuery", r#"{"q":"NameError: OR (y*)"}"#).unwrap(), r#"{"match":"nameerror* OR or*","terms":["nameerror","or"]}"#);
        let r = call("cardRank", r#"{"terms":["segmentation","fault"],"rows":[{"sig":"undefined","code":"segmentation fault","count":1,"at":1},{"sig":"Segmentation fault","count":1,"at":0}]}"#).unwrap();
        assert_eq!(r, r#"{"order":[1,0]}"#);
        assert_eq!(call("queryPlan", r#"{"q":"gradle build","limit":5}"#).unwrap(), r#"{"match":"\"gradle\" OR \"build\"","limit":5,"rows":20,"offset":0}"#);
        assert!(matches!(call("mindRank", r#"{"caller":"chat","actions":[],"seed":1}"#), Err(Error::Input(m)) if m == "actions: 1 to 32 names"));
        assert!(
            matches!(call("mindRank", r#"{"caller":"chat","learner":"x","actions":["a"],"seed":1}"#), Err(Error::Input(m)) if m == "a learner ranks only its own arms")
        );
        let r: Value = serde_json::from_str(&call("armUpdate", r#"{"reward":1}"#).unwrap()).unwrap();
        assert_eq!(r["n"], 1);
    }
}
