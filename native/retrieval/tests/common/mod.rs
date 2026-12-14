#![allow(dead_code)] // shared by the parity tests of both crates; each uses part of it
use serde_json::Value;
use std::sync::OnceLock;

/// native/parity/vectors.json, written by native/parity/gen.sh from the built Java.
pub fn vectors() -> &'static Value {
    static V: OnceLock<Value> = OnceLock::new();
    V.get_or_init(|| {
        let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../parity/vectors.json");
        let t = std::fs::read_to_string(p).unwrap_or_else(|e| panic!("{p}: {e}; run sh native/parity/gen.sh first"));
        serde_json::from_str(&t).expect("vectors.json")
    })
}
pub fn f32b(v: &Value) -> Option<f32> {
    v.as_u64().map(|b| f32::from_bits(b as u32))
}
pub fn f64b(v: &Value) -> f64 {
    f64::from_bits(v.as_i64().expect("double bits") as u64)
}
pub fn s(v: &Value) -> Option<&str> {
    v.as_str()
}
pub fn strs(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().map(|x| x.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default()
}

/// Counts cases and differences; prints the first few differences.
#[derive(Default)]
pub struct Tally {
    pub cases: usize,
    pub diffs: usize,
}
impl Tally {
    pub fn check(&mut self, what: &str, ok: bool, detail: impl FnOnce() -> String) {
        self.cases += 1;
        if !ok {
            self.diffs += 1;
            if self.diffs <= 5 {
                eprintln!("DIFF {what}: {}", detail());
            }
        }
    }
    pub fn done(&self, name: &str) {
        eprintln!("{name}: {} cases, {} differences", self.cases, self.diffs);
        assert_eq!(self.diffs, 0, "{name} differs from Java");
    }
}
