//! One question to the core from a shell, for the page tests (tools/check/testkit.js K.core): lines "op<TAB>json" in, the
//! answer's line out.
use std::io::BufRead;

fn main() {
    for l in std::io::stdin().lock().lines().map_while(Result::ok) {
        let (op, args) = l.split_once('\t').unwrap_or((&l, "{}"));
        println!("{}", meridian_jni::api::call(op, args).unwrap_or_else(|e| format!("{{\"ok\":false,\"why\":{:?}}}", format!("{e:?}"))));
    }
}
