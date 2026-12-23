#![deny(unsafe_code)]
//! Protocol-only MCP client & server library implementing MCP 2026-07-28 Streamable HTTP.
//!
//! Zero network code and zero external crates beyond workspace serde_json.
//! Meridian Core sends and receives bytes; this crate builds requests, parses
//! responses/SSE streams, sanitizes untrusted tool lists, validates tool calls,
//! and validates/formats server-side Streamable HTTP requests and responses.

pub mod call;
pub mod headers;
pub mod read;
pub mod request;
pub mod schema;
pub mod serve;
pub mod spec;
pub mod sse;
pub mod tools;

use serde_json::{json, Value};

/// Dispatch one JSON object containing "op": "request" | "read" | "tools" | "call" | "serve_read" | "serve_write".
pub fn run(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return json!({
            "ok": false,
            "why": "input must be a JSON object with an 'op' field (request, read, tools, call, serve_read, or serve_write)"
        });
    };
    let Some(op) = obj.get("op").and_then(Value::as_str) else {
        return json!({
            "ok": false,
            "why": "missing string 'op' field (expected: request, read, tools, call, serve_read, or serve_write)"
        });
    };
    run_op(op, input)
}

/// Dispatch an explicit op name with a JSON arguments object.
pub fn run_op(op: &str, input: &Value) -> Value {
    match op {
        "request" => request::build_request(input),
        "read" => read::read_response(input),
        "tools" => tools::process_tools(input),
        "call" => call::validate_call(input),
        "serve_read" => serve::serve_read(input),
        "serve_write" => serve::serve_write(input),
        other => json!({
            "ok": false,
            "why": format!("unknown op '{other}' (expected: request, read, tools, call, serve_read, or serve_write)")
        }),
    }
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
