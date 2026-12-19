//! Fuzz and speed tests for anti-unification (Tasks 1+2 of GROK-TASKS-2.md).
//! 5000 random card sets + speed tests. Tiny PRNG, no extra crates.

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
    fn u32(&mut self) -> u32 {
        self.next() as u32
    }
    fn f64(&mut self) -> f64 {
        (self.next() as f64) / (u64::MAX as f64)
    }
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
    if rng.f64() < 0.1 {
        c["proven"] = json!(false);
    }
    if rng.f64() < 0.05 {
        c.as_object_mut().unwrap().remove("lang");
    }
    if rng.f64() < 0.03 {
        c["wrong"] = json!(rng.u32());
    }
    c
}

#[test]
fn unify_fuzz_5000() {
    let mut rng = Rng(0xC0FFEE_u64);
    let mut slowest = 0u128;
    let mut slowest_desc = String::new();

    for i in 0..5000 {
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
        let elapsed = start.elapsed().as_micros();
        if elapsed > slowest {
            slowest = elapsed;
            slowest_desc = format!("set {i} with {n} cards took {elapsed} µs");
        }
        assert!(elapsed < 2_000_000, "mine_rules too slow: {elapsed} µs on set {i}");

        for r in &rules {
            assert!(r.support.len() >= 2, "rule support < 2: {:?}", r);
            check_rule(r, &cards);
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
            assert!(!text.is_empty());
        }
    }
    println!("Slowest: {slowest_desc}");
}

#[test]
fn mining_speed() {
    // 2000 cards realistic-ish
    let mut cards = Vec::new();
    for i in 0..2000 {
        let name = format!("var{i}");
        let wrong = format!("print {name}");
        let fixed = format!("print({name})");
        cards.push(json!({"id": format!("s{i}"), "lang": "python", "proven": true, "wrong": wrong, "fixed": fixed}));
    }
    let start = Instant::now();
    let _rules = mine_rules(&cards, 30);
    let t1 = start.elapsed().as_millis();
    println!("2000 cards: {t1} ms");
    assert!(t1 < 3000, "too slow: {t1} ms");

    // 300 long cards (60-80 tokens)
    let mut long = Vec::new();
    for i in 0..300 {
        let w = "token ".repeat(35) + &format!("x{i}");
        let f = "fixed ".repeat(35) + &format!("y{i}");
        long.push(json!({"id": format!("l{i}"), "lang": "js", "proven": true, "wrong": w, "fixed": f}));
    }
    let start = Instant::now();
    let _rules = mine_rules(&long, 10);
    let t2 = start.elapsed().as_millis();
    println!("300 long cards: {t2} ms");
    assert!(t2 < 3000, "too slow: {t2} ms");
}

/// A rule must rewrite every supporting card's changed line into exactly that card's fixed line, and no proven line
/// of its language into anything but that line's own fix (the regression guard). Added by Claude: the first version
/// computed the rewrites but checked nothing.
fn check_rule(r: &Rule, cards: &[Value]) {
    let pairs = |c: &Value| -> Vec<(String, String)> {
        let (Some(w), Some(f)) = (c.get("wrong").and_then(Value::as_str), c.get("fixed").and_then(Value::as_str)) else { return vec![] };
        let (wl, fl): (Vec<&str>, Vec<&str>) = (w.split('\n').collect(), f.split('\n').collect());
        if wl.len() != fl.len() {
            return vec![];
        }
        wl.iter().zip(fl.iter()).filter(|(a, b)| a != b && !a.trim().is_empty()).map(|(a, b)| (a.trim().to_string(), b.trim().to_string())).collect()
    };
    for sid in &r.support {
        let card = cards.iter().find(|c| c.get("id").and_then(Value::as_str) == Some(sid.as_str())).expect("a supporting card exists");
        assert!(
            pairs(card).iter().any(|(w, f)| r.rewrite(w).as_deref() == Some(f.as_str())),
            "rule {:?} does not rewrite its source {sid} into its fix",
            r.key()
        );
    }
    for c in cards {
        if c.get("proven").and_then(Value::as_bool) == Some(false) {
            continue;
        }
        if c.get("lang").and_then(Value::as_str).unwrap_or("") != r.lang {
            continue;
        }
        for (w, f) in pairs(c) {
            if let Some(out) = r.rewrite(&w) {
                assert_eq!(out, f, "rule {:?} turns proven line {w:?} into something else than its fix", r.key());
            }
        }
    }
}

/// Fix families with random names (ASCII, Croatian letters, emoji) and noise cards: rules must come out, and each
/// must hold on its sources and against every proven line (the guard), for 500 seeded libraries.
#[test]
fn rules_hold_on_their_sources() {
    let fams: [(&str, &str); 6] = [
        ("print {a}", "print({a})"),
        ("{a} = {b}.get({c})", "{a} = {b}.get({c}, None)"),
        ("if {a} == None:", "if {a} is None:"),
        ("{a}.has_key({b})", "{b} in {a}"),
        ("except {a}, {b}:", "except {a} as {b}:"),
        ("raise {a}, {b}", "raise {a}({b})"),
    ];
    let names = ["total", "name", "x1", "conf", "port_id", "brojač", "ključ", "čvor", "dat_😀", "q"];
    let mut rng = Rng(0x5EED);
    let mut mined = 0usize;
    for lib in 0..500 {
        let mut cards = Vec::new();
        let n = 6 + (rng.u32() as usize) % 30;
        for j in 0..n {
            if rng.f64() < 0.2 {
                cards.push(random_card(&mut rng, &format!("n{lib}-{j}")));
                continue;
            }
            let (w, f) = fams[(rng.u32() as usize) % fams.len()];
            let pick = |rng: &mut Rng| names[(rng.u32() as usize) % names.len()].to_string();
            let (a, b, c) = (pick(&mut rng), pick(&mut rng), pick(&mut rng));
            let fill = |t: &str| t.replace("{a}", &a).replace("{b}", &b).replace("{c}", &c);
            let indent = ["", "    ", "\t"][(rng.u32() as usize) % 3];
            cards.push(json!({"id": format!("f{lib}-{j}"), "lang": "python", "proven": rng.f64() > 0.1,
                "wrong": format!("{indent}{}", fill(w)), "fixed": format!("{indent}{}", fill(f))}));
        }
        let t = Instant::now();
        let rules = mine_rules(&cards, 50);
        assert!(t.elapsed().as_millis() < 2000);
        mined += rules.len();
        for r in &rules {
            check_rule(r, &cards);
        }
    }
    println!("rules checked on their sources and the guard: {mined}");
    assert!(mined > 500, "the families should give rules (got {mined})");
}
