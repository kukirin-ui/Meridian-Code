//! The Rust side of native/parity/java/Bench.java: the same workloads over the parity vectors.
//! Run: cargo run --release -p meridian_jni --example bench
use learning::voice::{summarise, Frame};
use retrieval::{card_search, text};
use serde_json::Value;
use std::time::Instant;

fn f32b(v: &Value) -> Option<f32> {
    v.as_u64().map(|b| f32::from_bits(b as u32))
}
fn strs(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().map(|x| x.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default()
}

fn main() {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../parity/vectors.json");
    let v: Value = serde_json::from_str(&std::fs::read_to_string(p).expect("run sh native/parity/gen.sh first")).expect("vectors.json");
    let score: Vec<(Vec<String>, String, String, String, String, f64)> = v["score"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| {
            (
                strs(&c["terms"]),
                c["sig"].as_str().unwrap().into(),
                c["etext"].as_str().unwrap().into(),
                c["file"].as_str().unwrap().into(),
                c["code"].as_str().unwrap().into(),
                f64::from_bits(c["count"].as_i64().unwrap() as u64),
            )
        })
        .collect();
    let strings: Vec<String> = v["text"].as_array().unwrap().iter().map(|c| c["s"].as_str().unwrap().to_string()).collect();
    type Turn = (i64, i64, Vec<Frame>, Vec<i32>, f32, bool, bool);
    let turns: Vec<Turn> = v["summarise"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| {
            (
                c["startMs"].as_i64().unwrap(),
                c["endMs"].as_i64().unwrap(),
                c["frames"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|f| Frame {
                        at_ms: f["atMs"].as_i64().unwrap(),
                        rms: f32b(&f["rms"]).unwrap(),
                        clipped: f32b(&f["clipped"]).unwrap(),
                        pitch_hz: f32b(&f["pitchHz"]),
                        pitch_conf: f32b(&f["pitchConf"]).unwrap(),
                        centroid_hz: f32b(&f["centroidHz"]),
                    })
                    .collect(),
                c["pausesMs"].as_array().unwrap().iter().map(|x| x.as_i64().unwrap() as i32).collect(),
                f32b(&c["floor"]).unwrap(),
                c["echo"].as_bool().unwrap(),
                c["routeChanged"].as_bool().unwrap(),
            )
        })
        .collect();
    let mut n = 0i64;
    let t0 = Instant::now();
    for _ in 0..100 {
        for (t, a, b, c, d, e) in &score {
            n += card_search::score(t, a, b, c, d, *e) as i64;
        }
    }
    let t1 = Instant::now();
    for _ in 0..100 {
        for s in &strings {
            n += (text::tokens(s).len() + card_search::terms(s).len()) as i64;
        }
    }
    let t2 = Instant::now();
    for _ in 0..50 {
        for (s, e, fr, p, fl, ec, ro) in &turns {
            n += summarise(*s, *e, fr, p, *fl, *ec, *ro).ms as i64;
        }
    }
    let t3 = Instant::now();
    let ms = |a: Instant, b: Instant| (b - a).as_secs_f64() * 1e3;
    println!(
        "rust cardScore {:.1} ms (300000 calls), tokens+terms {:.1} ms (300000 strings), summarise {:.1} ms (20000 turns) [{n}]",
        ms(t0, t1),
        ms(t1, t2),
        ms(t2, t3)
    );
}
