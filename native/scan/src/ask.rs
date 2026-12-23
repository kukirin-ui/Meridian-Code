//! `meridian-scan ask <base64 of {"root", "asks": [{"op", "q"}], "max"}>`: every question of one job in one process, on the fast cores.
//! The page's script did the folder's check and the base64 with a dozen helpers of the shell, each a fork and an exec on a phone.

use serde_json::{json, Value};
use std::path::PathBuf;

/// {"ok": true, "answers": [..]} in the order of the asks, or why the folder is not one to read
pub fn answer(order: &str) -> Value {
    let Some(o) = quick::b64::decode(order).and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else {
        return json!({ "ok": false, "why": "the question could not be read" });
    };
    if let Err(why) = enter(o["root"].as_str().unwrap_or("")) {
        return json!({ "ok": false, "why": why });
    }
    let max = o["max"].as_u64().unwrap_or(60_000) as usize;
    let answers: Vec<Value> = o["asks"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|a| {
            let mut q = a["q"].clone();
            q["root"] = json!("."); // the folder that was checked is the one that is read
            let r = crate::run(a["op"].as_str().unwrap_or(""), &q);
            if r.to_string().len() > max {
                json!({ "ok": false, "why": "the answer is too long; ask for less" })
            } else {
                r
            }
        })
        .collect();
    json!({ "ok": true, "answers": answers })
}

/// Goes into the project folder: one inside Termux's home or the shared storage, and never one of those two themselves.
fn enter(raw: &str) -> Result<(), String> {
    let real = |p: &str| std::fs::canonicalize(p).unwrap_or_else(|_| PathBuf::from(p));
    let home = std::env::var("HOME").unwrap_or_default();
    let raw = raw.trim();
    let named = match raw.strip_prefix("$HOME").or_else(|| raw.strip_prefix('~')) {
        Some(rest) if rest.is_empty() || rest.starts_with('/') => format!("{home}{rest}"),
        _ => raw.to_string(),
    };
    let dir = std::fs::canonicalize(&named).map_err(|_| "no such folder".to_string())?;
    let (home, shared) = (real(&home), real("/storage/emulated/0"));
    if dir == home || dir == shared || dir.parent().is_none() {
        return Err("choose the project folder itself".into());
    }
    if !(home.is_absolute() && dir.starts_with(&home) || dir.starts_with(&shared)) {
        return Err("the project folder must be inside your home or shared storage".into());
    }
    std::env::set_current_dir(&dir).map_err(|_| "no such folder".to_string())
}
