#![deny(unsafe_code)]

//! Meridian project reader (`meridian-scan`).
//!
//! Fast parallel code indexer, Personalized PageRank repo mapper, identifier finder,
//! linear-time regex searcher, symbol use resolver, and transitive impact analyzer.

#[allow(unsafe_code)]
pub mod affinity;
pub mod around;
pub mod ask;
pub mod cache;
pub mod gitignore;
pub mod graph;
pub mod lang;
pub mod lexer;
pub mod ops;
pub mod parse;
pub mod path;
pub mod regex;

use serde_json::{json, Value};

/// Executes a single scan operation, catching any panic and returning a JSON object.
pub fn run(op: &str, args: &Value) -> Value {
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| ops::dispatch(op, args)));
    match result {
        Ok(Ok(val)) => val,
        Ok(Err(why)) => json!({ "ok": false, "why": why }),
        Err(_) => json!({ "ok": false, "why": "internal error while scanning project" }),
    }
}
