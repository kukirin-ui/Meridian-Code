#![deny(unsafe_code)]
//! Deterministic 20-task evaluation harness (`meridian-eval`).
//!
//! Zero network code, zero model judges, zero external crates beyond workspace
//! `serde_json`. Provides three operations:
//! - `list`: return the 20 fixed tasks (without leaking hidden tests or answers).
//! - `grade`: deterministically grade direct tasks, or return hidden test files
//!   and commands for code tasks and grade their returned execution results.
//! - `compare`: compare two result sets on pass rate, timing, per-category
//!   breakdown, and an exact two-sided McNemar test.

pub mod compare;
pub mod grade;
pub mod tasks;

use serde_json::{json, Value};

/// Dispatch one JSON object containing `"op": "list" | "grade" | "compare"`.
/// Never panics.
pub fn run(input: &Value) -> Value {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let Some(obj) = input.as_object() else {
            return json!({
                "ok": false,
                "why": "input must be a JSON object with an 'op' field (list, grade, or compare)"
            });
        };
        let Some(op) = obj.get("op").and_then(Value::as_str) else {
            return json!({
                "ok": false,
                "why": "missing string 'op' field (expected: list, grade, or compare)"
            });
        };
        run_op(op, input)
    }))
    .unwrap_or_else(|_| json!({ "ok": false, "why": "internal error in eval::run" }))
}

/// Dispatch an explicit op name with a JSON arguments object. Never panics.
pub fn run_op(op: &str, input: &Value) -> Value {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| match op {
        "list" => tasks::list_tasks(input),
        "grade" => grade::grade_task(input),
        "compare" => compare::compare_results(input),
        other => json!({
            "ok": false,
            "why": format!("unknown op '{other}' (expected: list, grade, or compare)")
        }),
    }))
    .unwrap_or_else(|_| json!({ "ok": false, "why": "internal error in eval::run_op" }))
}

/// Parse a raw UTF-8 JSON string and run it, never panicking.
pub fn run_str(raw: &str) -> Value {
    if raw.trim().is_empty() {
        return json!({
            "ok": false,
            "why": "empty input on stdin (expected one JSON object with 'op')"
        });
    }
    match serde_json::from_str::<Value>(raw) {
        Ok(val) => run(&val),
        Err(e) => json!({
            "ok": false,
            "why": format!("invalid JSON on stdin: {e}")
        }),
    }
}
