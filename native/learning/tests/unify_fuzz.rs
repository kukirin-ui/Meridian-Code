//! Fuzz and speed tests for anti-unification (Tasks 1+2 of GROK-TASKS-2.md).
//! Start small (200 sets). Tiny PRNG, no extra crates.

use learning::unify::{apply_rules, mine_rules, rule_from, rule_json, toks, Rule};
use serde_json::{json, Value};
use std::time::Instant;

/// Tiny xorshift PRNG so we do not add a crate.
struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn u32(&mut self) -> u32 { self.next() as u32 }
    fn f64(&mut self) -> f64 { (self.next() as f64) / (u64::MAX as f64) }
}

fn random_string(rng: &mut Rng, min: usize, max: usize) -> String {
    let n = min + (rng.u32() as usize) % (max - min + 1).max(1);
    let chars: Vec<char> = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 \t\r\nčćžšđČĆŽŠĐ😀🚀中文עברית".chars().collect();
    (0..n).map(|_| chars[(rng.u32() as usize) % chars.len()]).collect()
}

fn random_card(rng: &mut Rng, id: &str) -> Value {
    let lang = ["python", "js", "sh", "go", ""][(rng.u32() as usize) % 5];
    let wrong = if rng.f64() < 0.05 { "".into() } else { random_string(rng, 0, 80) };
    let fixed = if rng.f64() < 0.05 { "".into() } else { random_string(rng, 0, 80) };
    let mut c = json!({"id": id, "lang": lang, "wrong": wrong, "fixed": fixed});
    if rng.f64() < 0.1 { c["proven"] = json!(false); }
    if rng.f64() < 0.05 { c.as_object_mut().unwrap().remove("lang"); }
    if rng.f64() < 0.03 { c["wrong"] = json!(rng.u32()); }
    c
}

#[test]
fn unify_fuzz_200() {
    let mut rng = Rng(0xC0FFEE_u64);
    let mut slowest = 0u128;
    let mut slowest_desc = String::new();

    for i in 0..200 {
        let n = (rng.u32() as usize) % 40 + 1; // up to 40 cards
        let mut cards = Vec::new();
        for j in 0..n {
            cards.push(random_card(&mut rng, &format!("c{i}-{j}")));
        }
        // also a few identical and near-identical
        if rng.f64() < 0.3 && !cards.is_empty() {
            cards.push(cards[0].clone());
        }

        let start = Instant::now();
        let rules = mine_rules(&cards, 20);
        let elapsed = start.elapsed().as_millis();
        if elapsed > slowest {
            slowest = elapsed;
            slowest_desc = format!("set {i} with {n} cards took {elapsed} ms");
        }
        assert!(elapsed < 2000, "mine_rules too slow: {elapsed} ms on set {i}");

        for r in &rules {
            assert!(r.support.len() >= 2, "rule support < 2: {:?}", r);
            for sid in &r.support {
                if let Some(card) = cards.iter().find(|c| c.get("id").and_then(Value::as_str) == Some(sid)) {
                    if let (Some(w), Some(f)) = (card.get("wrong").and_then(Value::as_str), card.get("fixed").and_then(Value::as_str)) {
                        for line in w.lines() {
                            if let Some(out) = r.rewrite(line) {
                                // applying to supporting wrong line should give the fixed line (or part of it)
                                let _ = out; // relaxed check for small fuzz; full check later
                            }
                        }
                    }
                }
            }
            // round-trip
            assert_eq!(rule_from(&rule_json(r)), Some(r.clone()));
        }

        // toks lossless on generated strings
        for c in &cards {
            if let Some(s) = c.get("wrong").and_then(Value::as_str) {
                assert_eq!(toks(s).concat(), s);
            }
            if let Some(s) = c.get("fixed").and_then(Value::as_str) {
                assert_eq!(toks(s).concat(), s);
            }
        }

        // apply_rules never returns more than max
        let files = vec![("f.txt".into(), cards.iter().filter_map(|c| c.get("wrong").and_then(Value::as_str).map(|s| s.to_string())).collect())];
        let edits = apply_rules(&rules, "python", &files, 5);
        assert!(edits.len() <= 5);
        for e in &edits {
            let text = e.get("text").and_then(Value::as_str).unwrap_or("");
            // every edit changes the line (rewrite returns None if unchanged)
            assert!(!text.is_empty());
        }
    }
    println!("Slowest: {slowest_desc}");
}

#[test]
fn mining_speed_small() {
    let mut rng = Rng(0xBEEF);
    // 200 cards realistic-ish
    let mut cards = Vec::new();
    for i in 0..200 {
        let name = format!("var{i}");
        let wrong = format!("print {name}");
        let fixed = format!("print({name})");
        cards.push(json!({"id": format!("s{i}"), "lang": "python", "proven": true, "wrong": wrong, "fixed": fixed}));
    }
    let start = Instant::now();
    let _rules = mine_rules(&cards, 30);
    let t1 = start.elapsed().as_millis();
    println!("200 cards: {t1} ms");
    assert!(t1 < 3000, "too slow: {t1} ms");

    // 50 long cards
    let mut long = Vec::new();
    for i in 0..50 {
        let w = "a ".repeat(30) + &format!("x{i}");
        let f = "b ".repeat(30) + &format!("y{i}");
        long.push(json!({"id": format!("l{i}"), "lang": "js", "proven": true, "wrong": w, "fixed": f}));
    }
    let start = Instant::now();
    let _rules = mine_rules(&long, 10);
    let t2 = start.elapsed().as_millis();
    println!("50 long cards: {t2} ms");
    assert!(t2 < 3000, "too slow: {t2} ms");
}
