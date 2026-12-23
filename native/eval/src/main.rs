#![deny(unsafe_code)]

use std::io::{self, Read, Write};

use serde_json::{json, Value};

fn main() {
    let answer = std::panic::catch_unwind(run_cli).unwrap_or_else(|_| {
        json!({ "ok": false, "why": "internal error while running meridian-eval" })
    });

    let mut out = io::stdout().lock();
    let _ = serde_json::to_writer(&mut out, &answer);
    let _ = out.write_all(b"\n");
    let _ = out.flush();
}

fn run_cli() -> Value {
    let cli_op = std::env::args().nth(1);

    let mut buf = String::new();
    if let Err(e) = io::stdin().read_to_string(&mut buf) {
        return json!({ "ok": false, "why": format!("cannot read stdin: {e}") });
    }

    if buf.trim().is_empty() {
        return json!({
            "ok": false,
            "why": "empty input on stdin; pass one JSON object (ops: list, grade, compare)"
        });
    }

    let val: Value = match serde_json::from_str(&buf) {
        Ok(v) => v,
        Err(e) => {
            return json!({ "ok": false, "why": format!("invalid JSON on stdin: {e}") });
        }
    };

    if let Some(op) = cli_op {
        if val.get("op").is_none() {
            return eval::run_op(&op, &val);
        }
    }

    eval::run(&val)
}
