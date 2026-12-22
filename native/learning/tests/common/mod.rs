use serde_json::Value;
use std::sync::OnceLock;

/// native/parity/vectors.json, written by native/parity/gen.sh from the Java at cd789494. It is not committed (23 MB) and
/// a fresh checkout (CI) has no Java history to write it, so without it the parity cases are skipped with a note, unless
/// MERIDIAN_PARITY=1 requires them (the desk check after gen.sh).
pub fn vectors() -> Option<&'static Value> {
    static V: OnceLock<Option<Value>> = OnceLock::new();
    V.get_or_init(|| {
        let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../parity/vectors.json");
        match std::fs::read_to_string(p) {
            Ok(t) => Some(serde_json::from_str(&t).expect("vectors.json")),
            Err(e) if std::env::var("MERIDIAN_PARITY").as_deref() == Ok("1") => panic!("{p}: {e}; run sh native/parity/gen.sh first"),
            Err(_) => {
                eprintln!("parity skipped: no {p} (sh native/parity/gen.sh writes it)");
                None
            }
        }
    })
    .as_ref()
}
/// the cases of one kind (none when the vectors are not there)
pub fn cases(kind: &str) -> &'static [Value] {
    vectors().and_then(|v| v[kind].as_array()).map_or(&[], Vec::as_slice)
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
