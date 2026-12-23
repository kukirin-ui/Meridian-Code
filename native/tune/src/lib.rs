//! Meridian's one optimizer: how a model runs fastest on this phone.
//!
//! Everything that looks for a faster setup asks here: Auto-tweak, the speed test, the thread sweep, the search model's
//! test (goal all, speed, threads, read) and Turbo's cores (start). This crate decides which run comes next, reads what
//! llama-bench said, scores it and says what wins and why. It touches nothing: the page runs the command in Termux,
//! Core's Fit answers for memory, the Governor gives the phone.
//!
//! - set: one way to run a model, as the page keeps it and as llama-bench options
//! - bench: llama-bench's output, and the one score (seconds for a typical turn)
//! - phone: the core groups, the published setup, the owner's table
//! - plan: what to run next, and the decision
#![forbid(unsafe_code)]

pub mod bench;
pub mod phone;
pub mod plan;
pub mod set;

use serde_json::{json, Map, Value};

/// `op`: next (the plan), read (llama-bench's output), start (the cores to use before anything is measured)
pub fn answer(a: &Map<String, Value>) -> Result<Value, String> {
    match a.get("op").and_then(Value::as_str).unwrap_or("next") {
        "next" => Ok(plan::Planner::new(a).answer()),
        "read" => {
            let (rows, secs, err) = bench::read(a.get("out").and_then(Value::as_str).unwrap_or(""));
            Ok(json!({"ok": true, "rows": rows.iter().map(bench::Row::json).collect::<Vec<_>>(), "secs": secs, "err": err}))
        }
        "start" => {
            let empty = Map::new();
            let p = phone::Phone::read(a.get("phone").and_then(Value::as_object).unwrap_or(&empty));
            Ok(start(a, &p))
        }
        x => Err(format!("unknown tune op {x}")),
    }
}

/// the threads and cores a GPU model starts with: measured on this phone, else published for its chip, else its big cores
fn start(a: &Map<String, Value>, p: &phone::Phone) -> Value {
    let now = set::Set::default();
    let known = a.get("known").and_then(Value::as_array).and_then(|k| k.first()).and_then(|k| k.get("set")).and_then(Value::as_object).map(set::Set::read);
    let chip = a.get("chip").and_then(Value::as_str).and_then(phone::chip).and_then(|x| phone::published(&x, p, &now)).filter(|s| !s.cores.is_empty());
    let (s, from) = match (known, chip) {
        (Some(s), _) => (s, "measured on this phone"),
        (None, Some(s)) => (s, "published for this chip"),
        _ => {
            let cores = p.big();
            let threads = cores.len().clamp(2, 4) as u32;
            (set::Set { cores, threads, ..now }, "the phone's big cores")
        }
    };
    json!({"ok": true, "threads": s.threads, "cores": set::cores_text(&s.cores), "from": from, "big": p.big().len()})
}
