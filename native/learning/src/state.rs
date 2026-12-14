//! The state.json AuralisStore keeps in Core's files (auralis/state.json): {profile, history, ledger}, read and written in
//! the same shape, so a phone's learned profile carries over. Numbers are read the way org.json's optInt/optLong/optDouble
//! read them (a missing value is 0, a missing double NaN); unknown features are skipped, as AuralisStore does.

use crate::voice::{Feature, FeatureStat, Features, Learner, LedgerEvent, Profile, SessionSummary};
use serde_json::{json, Map, Value};

fn opt_f64(o: &Map<String, Value>, k: &str) -> f64 {
    match o.get(k) {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => s.trim().parse().unwrap_or(f64::NAN),
        _ => f64::NAN,
    }
}
fn opt_i64(o: &Map<String, Value>, k: &str) -> i64 {
    match o.get(k) {
        Some(Value::Number(n)) => n.as_i64().unwrap_or_else(|| n.as_f64().map_or(0, |d| d as i64)),
        Some(Value::String(s)) => s.trim().parse::<f64>().map_or(0, |d| d as i64),
        _ => 0,
    }
}
fn opt_i32(o: &Map<String, Value>, k: &str) -> i32 {
    match o.get(k) {
        Some(Value::Number(n)) => n.as_i64().map(|v| v as i32).unwrap_or_else(|| n.as_f64().map_or(0, |d| d as i32)),
        Some(Value::String(s)) => s.trim().parse::<f64>().map_or(0, |d| d as i32),
        _ => 0,
    }
}
fn opt_str(o: &Map<String, Value>, k: &str) -> String {
    match o.get(k) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) | None => String::new(),
        Some(v) => v.to_string(),
    }
}

fn feats_of(o: Option<&Value>) -> Features {
    let mut out = Features::new();
    let Some(Value::Object(o)) = o else { return out };
    for (k, v) in o {
        if let (Some(f), Value::Object(s)) = (Feature::of(k), v) {
            out.insert(
                f,
                FeatureStat { median: opt_f64(s, "median") as f32, mad: opt_f64(s, "mad") as f32, n: opt_i32(s, "n"), confidence: opt_f64(s, "conf") as f32 },
            );
        }
    }
    out
}

/// AuralisStore.profileOf.
pub fn profile_of(o: &Map<String, Value>) -> Profile {
    let mut sessions = Vec::new();
    if let Some(Value::Array(a)) = o.get("sessions") {
        for s in a.iter().filter_map(Value::as_object) {
            sessions.push(SessionSummary {
                at_ms: opt_i64(s, "at"),
                turns: opt_i32(s, "turns"),
                voiced_min: opt_f64(s, "voicedMin") as f32,
                features: feats_of(s.get("features")),
            });
        }
    }
    let mut applied = Vec::new();
    if let Some(Value::Object(ap)) = o.get("applied") {
        for k in ap.keys() {
            applied.push((k.clone(), opt_i32(ap, k)));
        }
    }
    Profile { revision: opt_i32(o, "revision"), identity: feats_of(o.get("identity")), sessions, applied }
}

fn num(v: f32) -> Result<Value, String> {
    let d = v as f64;
    if !d.is_finite() {
        return Err("JSON does not allow non-finite numbers".into());
    }
    Ok(if d == (d as i64) as f64 { json!(d as i64) } else { json!(d) })
}
fn feats(m: &Features) -> Result<Value, String> {
    let mut o = Map::new();
    for (k, s) in m {
        o.insert(k.name().into(), json!({ "median": num(s.median)?, "mad": num(s.mad)?, "n": s.n, "conf": num(s.confidence)? }));
    }
    Ok(Value::Object(o))
}

/// AuralisStore.profileJson. Non-finite numbers are refused, as org.json refuses them.
pub fn profile_json(p: &Profile) -> Result<Value, String> {
    let mut ss = Vec::new();
    for s in &p.sessions {
        ss.push(json!({ "at": s.at_ms, "turns": s.turns, "voicedMin": num(s.voiced_min)?, "features": feats(&s.features)? }));
    }
    let mut ap = Map::new();
    for (k, v) in &p.applied {
        ap.insert(k.clone(), json!(v));
    }
    Ok(json!({ "revision": p.revision, "identity": feats(&p.identity)?, "applied": Value::Object(ap), "sessions": ss }))
}

/// AuralisStore.save's document: the profile, its earlier revisions and the last 500 ledger events.
pub fn save(l: &Learner) -> Result<String, String> {
    let mut h = Vec::new();
    for p in &l.history {
        h.push(profile_json(p)?);
    }
    let led: Vec<Value> = l.ledger[l.ledger.len().saturating_sub(500)..]
        .iter()
        .map(|e| json!({ "at": e.at_ms, "type": e.kind, "detail": e.detail, "revision": e.revision }))
        .collect();
    Ok(json!({ "profile": profile_json(l.profile())?, "history": h, "ledger": led }).to_string())
}

/// AuralisStore.load: restores the learner from the document; an error (and the learner unchanged) when it is not one.
pub fn load(l: &mut Learner, text: &str) -> Result<(), String> {
    let v: Value = serde_json::from_str(text).map_err(|e| format!("state is not JSON: {e}"))?;
    let o = v.as_object().ok_or("state is not a JSON object")?;
    let profile = o.get("profile").and_then(Value::as_object).ok_or("state has no profile")?;
    let hist = match o.get("history") {
        Some(Value::Array(a)) => a.iter().map(|p| p.as_object().map(profile_of).ok_or("a history entry is not an object")).collect::<Result<Vec<_>, _>>()?,
        _ => Vec::new(),
    };
    let led = match o.get("ledger") {
        Some(Value::Array(a)) => a
            .iter()
            .map(|e| {
                e.as_object()
                    .map(|e| LedgerEvent { at_ms: opt_i64(e, "at"), kind: opt_str(e, "type"), detail: opt_str(e, "detail"), revision: opt_i32(e, "revision") })
                    .ok_or("a ledger entry is not an object")
            })
            .collect::<Result<Vec<_>, _>>()?,
        _ => Vec::new(),
    };
    l.restore(profile_of(profile), hist, led);
    Ok(())
}
