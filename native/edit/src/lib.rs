#![deny(unsafe_code)]

//! Safe, atomic search/replace and patch engine (`meridian-edit`).

pub mod check;
pub mod diff;
pub mod matcher;
pub mod merge;
pub mod ops;
pub mod patch;
pub mod path;
pub mod undo;

use serde_json::{json, Value};

/// Executes a single edit operation, catching any panic and returning a JSON object.
pub fn run(op: &str, args: &Value) -> Value {
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| ops::dispatch(op, args)));
    match result {
        Ok(Ok(val)) => val,
        Ok(Err(why)) => json!({ "ok": false, "why": why }),
        Err(_) => json!({ "ok": false, "why": "internal error while running meridian-edit" }),
    }
}
