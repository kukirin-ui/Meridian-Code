#![deny(unsafe_code)]

use std::io::{self, Read, Write};

use serde_json::{json, Value};

fn main() {
    let answer = std::panic::catch_unwind(run_cli).unwrap_or_else(|_| {
        json!({ "ok": false, "why": "internal error while running meridian-scan" })
    });

    let mut out = io::stdout().lock();
    let _ = serde_json::to_writer(&mut out, &answer);
    let _ = out.write_all(b"\n");
    let _ = out.flush();
}

fn run_cli() -> Value {
    let Some(op) = std::env::args().nth(1) else {
        return json!({
            "ok": false,
            "why": "usage: meridian-scan <index|map|find|search|uses|impact|around|edges|ask>"
        });
    };

    if op == "ask" {
        quick::cores::pin(&quick::cores::fast());
        return scan::ask::answer(&std::env::args().nth(2).unwrap_or_default());
    }

    let mut buf = String::new();
    if let Err(e) = io::stdin().read_to_string(&mut buf) {
        return json!({ "ok": false, "why": format!("cannot read stdin: {e}") });
    }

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

    scan::run(&op, &args)
}
