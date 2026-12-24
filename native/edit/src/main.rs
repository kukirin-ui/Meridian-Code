#![deny(unsafe_code)]

use std::io::{self, Read, Write};

use serde_json::{json, Value};

const MAX_STDIN_BYTES: u64 = 16 * 1024 * 1024;

fn main() {
    let answer = std::panic::catch_unwind(run_cli).unwrap_or_else(|_| json!({ "ok": false, "why": "internal error while running meridian-edit" }));

    let mut out = io::stdout().lock();
    let _ = serde_json::to_writer(&mut out, &answer);
    let _ = out.write_all(b"\n");
    let _ = out.flush();
}

fn run_cli() -> Value {
    let Some(op) = std::env::args().nth(1) else {
        return json!({
            "ok": false,
            "why": "usage: meridian-edit <apply|check|undo>"
        });
    };

    let mut raw = Vec::new();
    if let Err(e) = io::stdin().take(MAX_STDIN_BYTES + 1).read_to_end(&mut raw) {
        return json!({ "ok": false, "why": format!("cannot read stdin: {e}") });
    }
    if raw.len() as u64 > MAX_STDIN_BYTES {
        return json!({ "ok": false, "why": "stdin exceeds the 16 MB limit" });
    }
    let buf = match String::from_utf8(raw) {
        Ok(s) => s,
        Err(e) => {
            return json!({ "ok": false, "why": format!("stdin is not valid UTF-8: {e}") });
        }
    };

    let args: Value = if buf.trim().is_empty() {
        json!({})
    } else {
        match serde_json::from_str(&buf) {
            Ok(v) => v,
            Err(e) => {
                return json!({ "ok": false, "why": format!("invalid JSON on stdin: {e}") });
            }
        }
    };

    edit::run(&op, &args)
}
