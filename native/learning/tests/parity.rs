//! The Learning Kernel against the Java it replaces (vectors from native/parity/gen.sh).
mod common;
use common::*;
use javacompat::{strict_log, JavaRandom};
use learning::bandit::{mind_rank, Ranker, StoredArm};
use learning::state;
use learning::voice::*;
use serde_json::{json, Value};

fn turn(v: &Value) -> TurnSummary {
    TurnSummary {
        at_ms: v["atMs"].as_i64().unwrap(),
        ms: v["ms"].as_i64().unwrap() as i32,
        voiced_ratio: f32b(&v["voicedRatio"]).unwrap(),
        pitch_st: f32b(&v["pitchSt"]),
        pitch_range_st: f32b(&v["pitchRangeSt"]),
        level_db: f32b(&v["levelDb"]).unwrap(),
        snr_db: f32b(&v["snrDb"]).unwrap(),
        clipped: f32b(&v["clipped"]).unwrap(),
        syllables_per_s: f32b(&v["syllablesPerS"]),
        centroid_hz: f32b(&v["centroidHz"]),
        pauses_ms: v["pausesMs"].as_array().unwrap().iter().map(|x| x.as_i64().unwrap() as i32).collect(),
        decision: Decision::of(v["decision"].as_str().unwrap()).unwrap(),
        reasons: strs(&v["reasons"]),
    }
}
fn bits(x: Option<f32>) -> Value {
    x.map_or(Value::Null, |f| json!(f.to_bits() as u64))
}
fn turn_json(t: &TurnSummary) -> Value {
    json!({"atMs": t.at_ms, "ms": t.ms, "voicedRatio": bits(Some(t.voiced_ratio)), "pitchSt": bits(t.pitch_st), "pitchRangeSt": bits(t.pitch_range_st), "levelDb": bits(Some(t.level_db)),
        "snrDb": bits(Some(t.snr_db)), "clipped": bits(Some(t.clipped)), "syllablesPerS": bits(t.syllables_per_s), "centroidHz": bits(t.centroid_hz), "pausesMs": t.pauses_ms, "decision": t.decision.name(), "reasons": t.reasons})
}
fn feats_json(f: &Features) -> Value {
    let mut o = serde_json::Map::new();
    for (k, s) in f {
        o.insert(k.name().into(), json!({"median": bits(Some(s.median)), "mad": bits(Some(s.mad)), "n": s.n, "confidence": bits(Some(s.confidence))}));
    }
    Value::Object(o)
}
fn session_json(s: &Option<SessionSummary>) -> Value {
    s.as_ref().map_or(Value::Null, |s| json!({"atMs": s.at_ms, "turns": s.turns, "voicedMin": bits(Some(s.voiced_min)), "features": feats_json(&s.features)}))
}
fn profile_json(p: &Profile) -> Value {
    let mut ap = serde_json::Map::new();
    for (k, v) in &p.applied {
        ap.insert(k.clone(), json!(v));
    }
    json!({"revision": p.revision, "identity": feats_json(&p.identity), "sessions": p.sessions.iter().map(|s| session_json(&Some(s.clone()))).collect::<Vec<_>>(), "applied": ap})
}
fn learner_json(l: &Learner) -> Value {
    json!({"profile": profile_json(l.profile()), "history": l.history.iter().map(profile_json).collect::<Vec<_>>(),
        "ledger": l.ledger.iter().map(|e| json!({"atMs": e.at_ms, "type": e.kind, "detail": e.detail, "revision": e.revision})).collect::<Vec<_>>(), "pending": l.pending_turns()})
}

#[test]
fn learner_matches_java() {
    let mut t = Tally::default();
    let mut ops_n = 0;
    for (i, sc) in vectors()["learning"].as_array().unwrap().iter().enumerate() {
        let c = &sc["config"];
        let cfg = if c.is_null() {
            Config::default()
        } else {
            Config {
                min_turns: c["minTurns"].as_i64().unwrap() as i32,
                min_sessions: c["minSessions"].as_i64().unwrap() as i32,
                min_voiced_min: f32b(&c["minVoicedMin"]).unwrap(),
                min_agreement: f32b(&c["minAgreement"]).unwrap(),
                keep_sessions: c["keepSessions"].as_i64().unwrap() as i32,
            }
        };
        let mut l = Learner::new(cfg);
        for op in sc["ops"].as_array().unwrap() {
            ops_n += 1;
            match op["op"].as_str().unwrap() {
                "observe" => {
                    let d = l.observe(turn(&op["turn"]));
                    t.check("observe", d.name() == op["result"], || format!("scenario {i}"));
                }
                "finishSession" => {
                    let r = session_json(&l.finish_session(op["atMs"].as_i64().unwrap()));
                    t.check("finishSession", r == op["result"], || format!("scenario {i}: {r} vs {}", op["result"]));
                }
                "proposals" => {
                    let ps: Vec<Value> = l.proposals().iter().map(|p| json!({"key": p.key, "value": p.value, "why": p.why})).collect();
                    t.check("proposals", Value::Array(ps.clone()) == op["result"], || format!("scenario {i}: {ps:?} vs {}", op["result"]));
                    if let Some(a) = op.get("approve") {
                        l.approve(a["key"].as_str().unwrap(), a["value"].as_i64().unwrap() as i32, a["atMs"].as_i64().unwrap());
                    }
                }
                "rollback" => {
                    let r = l.rollback(op["to"].as_i64().unwrap() as i32, op["atMs"].as_i64().unwrap());
                    t.check("rollback", json!(r) == op["result"], || format!("scenario {i}"));
                }
                "reset" => l.reset(op["atMs"].as_i64().unwrap()),
                "approve" => l.approve(op["key"].as_str().unwrap(), op["value"].as_i64().unwrap() as i32, op["atMs"].as_i64().unwrap()),
                o => panic!("unknown op {o}"),
            }
        }
        let fin = learner_json(&l);
        t.check("final state", fin == sc["final"], || {
            let (a, b) = (fin.to_string(), sc["final"].to_string());
            let k = a.bytes().zip(b.bytes()).position(|(x, y)| x != y).unwrap_or(0);
            format!(
                "scenario {i} at {k}: rust ..{}.. java ..{}..",
                &a[k.saturating_sub(80)..(k + 80).min(a.len())],
                &b[k.saturating_sub(80)..(k + 80).min(b.len())]
            )
        });
        /* the state.json the phone keeps: Java's text loads into the same learner, and Rust's text loads back the same */
        let mut from_java = Learner::new(cfg);
        state::load(&mut from_java, sc["stateText"].as_str().unwrap()).unwrap();
        let mut want = learner_json(&l);
        want["pending"] = json!(0);
        if let Value::Array(led) = &mut want["ledger"] {
            let cut = led.len().saturating_sub(500);
            led.drain(..cut);
        }
        t.check("state.json from Java", learner_json(&from_java) == want, || format!("scenario {i}"));
        let mut round = Learner::new(cfg);
        state::load(&mut round, &state::save(&l).unwrap()).unwrap();
        t.check("state.json round trip", learner_json(&round) == want, || format!("scenario {i}"));
    }
    eprintln!("learner ops replayed: {ops_n}");
    t.done("learning");
}

#[test]
fn summarise_matches_java() {
    let mut t = Tally::default();
    for c in vectors()["summarise"].as_array().unwrap() {
        let fr: Vec<Frame> = c["frames"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| Frame {
                at_ms: f["atMs"].as_i64().unwrap(),
                rms: f32b(&f["rms"]).unwrap(),
                clipped: f32b(&f["clipped"]).unwrap(),
                pitch_hz: f32b(&f["pitchHz"]),
                pitch_conf: f32b(&f["pitchConf"]).unwrap(),
                centroid_hz: f32b(&f["centroidHz"]),
            })
            .collect();
        let pauses: Vec<i32> = c["pausesMs"].as_array().unwrap().iter().map(|x| x.as_i64().unwrap() as i32).collect();
        let r = turn_json(&summarise(
            c["startMs"].as_i64().unwrap(),
            c["endMs"].as_i64().unwrap(),
            &fr,
            &pauses,
            f32b(&c["floor"]).unwrap(),
            c["echo"].as_bool().unwrap(),
            c["routeChanged"].as_bool().unwrap(),
        ));
        t.check("summarise", r == c["result"], || format!("{r} vs {}", c["result"]));
    }
    t.done("summarise");
}

#[test]
fn bandit_matches_java() {
    let mut t = Tally::default();
    for c in vectors()["bandit"].as_array().unwrap() {
        let mut r = Ranker::new(f64b(&c["lambda"])).unwrap();
        let mut rnd = JavaRandom::new(c["seed"].as_i64().unwrap());
        let acts = strs(&c["actions"]);
        for op in c["ops"].as_array().unwrap() {
            let ctx = s(&op["ctx"]);
            match op["op"].as_str().unwrap() {
                "choose" => {
                    let p = r.choose(&acts, ctx, &mut rnd);
                    t.check("choose", json!(p) == op["result"], || format!("{p:?} vs {}", op["result"]));
                }
                "update" => {
                    r.update(op["action"].as_str().unwrap(), ctx, f64b(&op["reward"]));
                    let a = r.arm(op["action"].as_str().unwrap(), ctx).clone();
                    t.check(
                        "update",
                        a.alpha.to_bits() == f64b(&op["alpha"]).to_bits() && a.beta.to_bits() == f64b(&op["beta"]).to_bits() && json!(a.n) == op["n"],
                        || format!("{a:?}"),
                    );
                }
                _ => {
                    let k = r.rank(&acts, ctx);
                    t.check("rank", json!(k) == op["result"], || format!("{k:?} vs {}", op["result"]));
                }
            }
        }
    }
    t.done("bandit");
}

#[test]
fn mind_rank_matches_java() {
    let mut t = Tally::default();
    for c in vectors()["rank"].as_array().unwrap() {
        let arms = c["arms"].as_object().unwrap();
        let input = &c["in"];
        let acts = strs(&input["actions"]);
        let prior = input.get("prior").map(|p| (f64b(&p[0]), f64b(&p[1])));
        let mut rnd = JavaRandom::new(c["seed"].as_i64().unwrap());
        let out = mind_rank(
            None,
            "chat",
            &acts,
            s(&input["ctx"]),
            prior,
            |k| arms.get(k).map(|a| StoredArm { alpha: f64b(&a[0]), beta: f64b(&a[1]), n: a[2].as_i64().unwrap() }),
            &mut rnd,
        )
        .unwrap();
        let got = json!({"ok": true, "ranked": out.iter().map(|r| json!({"action": r.action, "p": r.p.to_bits() as i64, "mean": r.mean.to_bits() as i64, "n": r.n})).collect::<Vec<_>>()});
        t.check("mind.rank", got == c["result"], || format!("{got} vs {}", c["result"]));
    }
    t.done("mind.rank");
}

#[test]
fn java_random_and_strict_log_match_java() {
    let mut t = Tally::default();
    let r = &vectors()["random"];
    for c in r[0].as_array().unwrap() {
        let mut x = JavaRandom::new(c["seed"].as_i64().unwrap());
        for (i, v) in c["seq"].as_array().unwrap().iter().enumerate() {
            let got = if i % 2 == 0 { x.next_double() } else { x.next_gaussian() };
            t.check("random", got.to_bits() == f64b(v).to_bits(), || format!("{got} vs {}", f64b(v)));
        }
    }
    for p in r[1].as_array().unwrap() {
        let (v, l) = (f64b(&p[0]), f64b(&p[1]));
        t.check("StrictMath.log", strict_log(v).to_bits() == l.to_bits(), || format!("log({v}) = {} vs {l}", strict_log(v)));
    }
    t.done("random + StrictMath.log");
}
