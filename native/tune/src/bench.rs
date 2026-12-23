//! What llama-bench said (-o jsonl), and what it is worth: one measure and one score for every test in Meridian.

use crate::set::bits;
use serde_json::{json, Value};

/// a typical turn: this many tokens read and written
pub const TURN_READ: f64 = 800.0;
pub const TURN_WRITE: f64 = 256.0;

/// one line of llama-bench
#[derive(Clone, Debug, PartialEq)]
pub struct Row {
    pub t: u32,
    /// the cores it was held to, as a mask (0: not held)
    pub mask: u64,
    pub ub: u32,
    pub b: u32,
    pub fa: Option<bool>,
    pub poll: u32,
    pub depth: u32,
    pub reads: bool,
    pub tps: f64,
    /// spread of the repetitions, as a share of the speed
    pub spread: f64,
    pub reps: u32,
}

impl Row {
    pub fn json(&self) -> Value {
        json!({"t": self.t, "mask": self.mask, "ub": self.ub, "b": self.b, "fa": self.fa, "poll": self.poll, "d": self.depth, "reads": self.reads, "tps": self.tps, "spread": self.spread, "reps": self.reps})
    }
    pub fn of(v: &Value) -> Option<Row> {
        let n = |k: &str| v.get(k).and_then(Value::as_f64).unwrap_or(0.0);
        let tps = n("tps");
        (tps > 0.0 && tps.is_finite()).then(|| Row {
            t: n("t") as u32,
            mask: n("mask") as u64,
            ub: n("ub") as u32,
            b: n("b") as u32,
            fa: v.get("fa").and_then(Value::as_bool),
            poll: n("poll") as u32,
            depth: n("d") as u32,
            reads: v.get("reads").and_then(Value::as_bool).unwrap_or(false),
            tps,
            spread: n("spread"),
            reps: (n("reps") as u32).max(1),
        })
    }
}

/// llama-bench's own names; numbers come as numbers, older builds wrote flash_attn as true/false
fn row(v: &Value) -> Option<Row> {
    let n = |k: &str| v.get(k).and_then(|x| x.as_f64().or_else(|| x.as_str()?.parse().ok())).unwrap_or(0.0);
    let (prompt, gen, tps) = (n("n_prompt"), n("n_gen"), n("avg_ts"));
    // a run that mixes both (-pg) says nothing about either
    if !(tps > 0.0 && tps.is_finite()) || (prompt > 0.0) == (gen > 0.0) {
        return None;
    }
    let fa = match v.get("flash_attn") {
        Some(Value::Bool(b)) => Some(*b),
        Some(Value::Null) | None => None,
        Some(_) => match n("flash_attn") as i64 {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        },
    };
    Some(Row {
        t: n("n_threads") as u32,
        mask: v.get("cpu_mask").and_then(Value::as_str).map_or(0, bits),
        ub: n("n_ubatch") as u32,
        b: n("n_batch") as u32,
        fa,
        poll: n("poll") as u32,
        depth: n("n_depth") as u32,
        reads: prompt > 0.0,
        tps,
        spread: n("stddev_ts") / tps,
        reps: v.get("samples_ts").and_then(Value::as_array).map_or(1, |s| s.len().max(1)) as u32,
    })
}

/// the whole output of one run: its rows, how long it took, and what went wrong
pub fn read(out: &str) -> (Vec<Row>, f64, String) {
    let (mut rows, mut secs, mut err): (Vec<Row>, f64, Vec<String>) = (vec![], 0.0, vec![]);
    for l in out.lines() {
        let l = l.trim();
        if l.starts_with('{') {
            rows.extend(serde_json::from_str::<Value>(l).ok().as_ref().and_then(row));
        } else if let Some(s) = l.strip_prefix("TIME|") {
            secs = s.parse().unwrap_or(0.0);
        } else if let Some(e) = l.strip_prefix("ERR|") {
            err.push(e.trim().into());
        } else if l.starts_with("MISSING") {
            err.push("the model file was not found".into());
        } else if l.starts_with("NOBENCH") {
            err.push("llama-bench is not installed. In Termux: pkg install llama-cpp".into());
        }
    }
    (rows, secs, err.join(" "))
}

/// what one setup measured: reading and writing, with an empty chat and with a long one in it
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Speed {
    pub pp: f64,
    pub tg: f64,
    pub pp2: f64,
    pub tg2: f64,
    /// the spread of a turn's time over the repetitions, as a share of it (the standard error, not the deviation)
    pub error: f64,
    pub reps: u32,
    pub hot: bool,
    pub temp: f64,
}

impl Speed {
    pub fn ran(&self) -> bool {
        self.pp > 0.0 && self.tg > 0.0
    }
    /// seconds for a typical turn, the mean of an empty chat and one with a long chat in it when that was measured
    pub fn turn(&self) -> f64 {
        if !self.ran() {
            return f64::INFINITY;
        }
        let s = TURN_READ / self.pp + TURN_WRITE / self.tg;
        if self.pp2 > 0.0 && self.tg2 > 0.0 {
            (s + TURN_READ / self.pp2 + TURN_WRITE / self.tg2) / 2.0
        } else {
            s
        }
    }
    pub fn json(&self) -> Value {
        let r = |x: f64| (x * 100.0).round() / 100.0;
        json!({"pp": r(self.pp), "tg": r(self.tg), "pp2": r(self.pp2), "tg2": r(self.tg2), "turn": if self.ran() { json!(r(self.turn())) } else { Value::Null }, "hot": self.hot, "temp": r(self.temp), "reps": self.reps})
    }
    /// reading from one row and writing from another; w is what each weighs in a turn
    pub fn from(rows: &[(&Row, bool)]) -> Speed {
        let mut s = Speed { reps: u32::MAX, ..Speed::default() };
        let mut var = 0.0;
        let mut time = 0.0;
        for (r, deep) in rows {
            let part = if r.reads { TURN_READ } else { TURN_WRITE } / r.tps;
            time += part;
            var += (part * r.spread).powi(2) / r.reps as f64;
            s.reps = s.reps.min(r.reps);
            *match (r.reads, *deep) {
                (true, false) => &mut s.pp,
                (true, true) => &mut s.pp2,
                (false, false) => &mut s.tg,
                (false, true) => &mut s.tg2,
            } = r.tps;
        }
        s.error = if time > 0.0 { var.sqrt() / time } else { 0.0 };
        if s.reps == u32::MAX {
            s.reps = 0;
        }
        s
    }
    /// two measurements of the same setup, as one
    pub fn with(&self, o: &Speed) -> Speed {
        let (a, b) = (self.reps.max(1) as f64, o.reps.max(1) as f64);
        // speeds are averaged as times, the way a turn adds them up
        let m = |x: f64, y: f64| if x > 0.0 && y > 0.0 { (a + b) / (a / x + b / y) } else { x.max(y) };
        // how far the two rounds were apart counts too: repetitions inside one run share its temperature
        let between = if self.ran() && o.ran() { (self.turn() / o.turn()).ln().abs() / 2.0 } else { 0.0 };
        let inside = ((self.error * a).powi(2) + (o.error * b).powi(2)).sqrt() / (a + b);
        Speed {
            pp: m(self.pp, o.pp),
            tg: m(self.tg, o.tg),
            pp2: m(self.pp2, o.pp2),
            tg2: m(self.tg2, o.tg2),
            error: inside.max(between),
            reps: self.reps + o.reps,
            hot: self.hot && o.hot,
            temp: self.temp.max(o.temp),
        }
    }
}
