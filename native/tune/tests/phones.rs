//! The optimizer against phones whose true speeds are known: it only sees llama-bench's output, as on a real one.

use serde_json::{json, Map, Value};
use std::collections::HashMap;

struct Rng(u64);
impl Rng {
    fn unit(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (self.0 >> 33) as f64 / (1u64 << 31) as f64
    }
    fn noise(&mut self, sd: f64) -> f64 {
        1.0 + sd * ((0..12).map(|_| self.unit()).sum::<f64>() - 6.0)
    }
}

#[derive(Clone, Debug, Default)]
struct Opt {
    v: HashMap<String, String>,
}
impl Opt {
    fn parse(args: &str) -> Opt {
        let w: Vec<&str> = args.split_whitespace().collect();
        Opt { v: w.chunks(2).map(|c| (c[0].to_string(), c[1].to_string())).collect() }
    }
    fn get(&self, k: &str) -> &str {
        self.v.get(k).map_or("", |s| s)
    }
    fn list(&self, k: &str, or: u32) -> Vec<u32> {
        self.v.get(k).map_or(vec![or], |s| s.split(',').map(|x| x.parse().unwrap()).collect())
    }
}

/// tokens per second: reading (ub, fa) or writing, at a depth
type Truth = fn(ngl: u32, mask: u64, t: u32, ub: u32, fa: bool, depth: u32, reads: bool, sme: &str, bin: &str) -> f64;

/// the owner's S26, after his own tables (github.com/kukirin-ui/s26-llamacpp-tuning, RESULTS.md 1 to 7): on the CPU cores
/// 6-9 with 4 threads read 464 and write 120.5 t/s, 6-8 with 3 threads 279 and 107.5; the GPU reads 2200 and writes 109
/// with either; with a long chat flash attention writes faster there and reads about 8 times slower
#[allow(clippy::too_many_arguments)]
fn s26(ngl: u32, mask: u64, t: u32, ub: u32, fa: bool, depth: u32, reads: bool, sme: &str, _bin: &str) -> f64 {
    let ids: Vec<u32> = (0..10).filter(|i| mask == 0 || mask >> i & 1 == 1).collect();
    // with fewer threads than cores the fastest cores do the work; threads beyond the cores wait for each other
    let used: Vec<u32> = ids.iter().rev().take(t as usize).copied().collect();
    let over = if t as usize > ids.len() { 0.4 } else { 1.0 };
    let (big, small) = (used.iter().filter(|i| **i >= 6).count() as f64, used.iter().filter(|i| **i < 6).count() as f64);
    let prime = used.contains(&9);
    let cpu_read = (big * 93.0 * if prime { 1.249 } else { 1.0 } + small * 25.0) * over * if sme == "off" { 0.7 } else { 1.0 };
    let cpu_write = 107.5 * (big / 3.0).min(1.0) * if prime && big > 3.0 { 1.121 } else { 1.0 } * over * if small > 0.0 { 0.6 } else { 1.0 };
    let gpu = match (reads, depth > 0, fa) {
        (true, false, _) => 2200.0,
        (true, true, true) => 147.0,
        (true, true, false) => 1118.0,
        (false, false, _) => 109.4,
        (false, true, true) => 90.0,
        (false, true, false) => 72.0,
    } * if !reads && t < 3 { 0.9 } else { 1.0 }
        * if reads && ub < 128 && !fa { 0.9 } else { 1.0 }
        * over.max(0.8);
    let cpu = if reads { cpu_read * if depth > 0 { 0.4 } else { 1.0 } } else { cpu_write * if depth > 0 { 0.4 } else { 1.0 } };
    if ngl == 0 {
        cpu
    } else if ngl >= 30 {
        gpu
    } else {
        let share = ngl as f64 / 30.0;
        1.0 / (share / gpu + (1.0 - share) / cpu)
    }
}

fn phone() -> Value {
    json!({"cpus": (0..10).map(|i| json!({"id": i, "max": if i == 9 { 3800000 } else if i >= 6 { 3260000 } else { 2760000 }})).collect::<Vec<_>>(), "sme": true, "gpu": true, "xclipse": true, "bins": []})
}
fn ask(now: Value) -> Map<String, Value> {
    json!({"goal": "all", "phone": phone(), "chip": "s5e9965 | Samsung Xclipse 960", "model": {"layers": 30, "file": "/m/Qwen3.5-4B-Q4_K_M.gguf"}, "now": now, "runs": {}}).as_object().unwrap().clone()
}

struct Lab {
    truth: Truth,
    noise: f64,
    rng: Rng,
    loads: usize,
    tests: usize,
    /// a value llama-bench stops at
    breaks: Option<(&'static str, u32)>,
}
impl Lab {
    fn new(noise: f64, seed: u64) -> Lab {
        Lab { truth: s26, noise, rng: Rng(seed * 7919 + 1), loads: 0, tests: 0, breaks: None }
    }
    fn bench(&mut self, run: &Value) -> String {
        let o = Opt::parse(run["args"].as_str().unwrap());
        let (p, n, r) = (o.list("-p", 0)[0], o.list("-n", 0)[0], o.list("-r", 1)[0]);
        let masks: Vec<u64> = o.get("-C").split(',').map(tune::set::bits).collect();
        let ngl = o.list("-ngl", 0)[0];
        self.loads += 1;
        let mut out = String::from("load_backend: loaded CPU\n");
        for b in o.list("-b", 2048) {
            for ub in o.list("-ub", 512) {
                for fa in o.list("-fa", 0) {
                    for (t, mask) in o.list("-t", 4).iter().flat_map(|t| masks.iter().map(|m| (*t, *m))) {
                        for d in o.list("-d", 0) {
                            for poll in o.list("--poll", 50) {
                                if self.breaks == Some(("ub", ub)) || self.breaks == Some(("fa", fa)) || (self.breaks == Some(("gpu", 0)) && ngl > 0) {
                                    return out + "ERR|error: failed to create context\nTIME|3\n";
                                }
                                for (reads, k) in [(true, p), (false, n)] {
                                    if k == 0 {
                                        continue;
                                    }
                                    self.tests += 1;
                                    let v = (self.truth)(
                                        ngl,
                                        mask,
                                        t,
                                        ub.min(k.max(1)),
                                        fa == 1,
                                        d,
                                        reads,
                                        run["sme"].as_str().unwrap(),
                                        run["bin"].as_str().unwrap(),
                                    );
                                    let s: Vec<f64> = (0..r).map(|_| v * self.rng.noise(self.noise)).collect();
                                    let m = s.iter().sum::<f64>() / r as f64;
                                    let sd = if r > 1 { (s.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (r - 1) as f64).sqrt() } else { 0.0 };
                                    out += &format!(
                                        "{}\n",
                                        json!({"cpu_mask": format!("0x{mask:x}"), "n_batch": b, "n_ubatch": ub, "n_threads": t, "flash_attn": fa, "poll": poll, "n_prompt": if reads { k } else { 0 }, "n_gen": if reads { 0 } else { k }, "n_depth": d, "avg_ts": m, "stddev_ts": sd, "samples_ts": s})
                                    );
                                }
                            }
                        }
                    }
                }
            }
        }
        out + "TIME|9\n"
    }
    fn go(&mut self, mut a: Map<String, Value>) -> Value {
        let mut runs = Map::new();
        let mut left = usize::MAX;
        for _ in 0..200 {
            a.insert("runs".into(), Value::Object(runs.clone()));
            let r = tune::answer(&a).unwrap();
            if r["do"] == "done" {
                return r;
            }
            let run = &r["run"];
            let id = run["id"].as_str().unwrap().to_string();
            assert!(!runs.contains_key(&id), "the same run is never asked twice: {id}");
            assert!(r["left"].as_u64().unwrap() >= 1 && r["secs"].as_f64().unwrap() > 0.0);
            left = left.min(r["left"].as_u64().unwrap() as usize);
            let out = self.bench(run);
            let got = tune::answer(json!({"op": "read", "out": out}).as_object().unwrap()).unwrap();
            runs.insert(id, got);
        }
        panic!("the plan does not end")
    }
}

/// a turn's true seconds for the settings the page would keep
fn turn(truth: Truth, set: &Value) -> f64 {
    let n = |k: &str, or: u32| set[k].as_u64().map_or(or, |x| x as u32);
    let mask = tune::set::cores_of(set["cores"].as_str().unwrap_or("")).iter().fold(0u64, |m, i| m | 1 << i);
    let ngl = if set["backend"] == "cpu" { 0 } else { n("ngl", 99) };
    let (t, sme) = (n("threads", 4), set["sme"].as_str().unwrap_or(""));
    let tb = n("tb", t);
    let v = |t, d, reads| truth(ngl, mask, t, n("ub", 512), set["fa"] == "on", d, reads, sme, "");
    [0, 2048].iter().map(|d| 800.0 / v(tb, *d, true) + 256.0 / v(t, *d, false)).sum::<f64>() / 2.0
}
/// the best there is, by trying everything the phone model knows
fn best(truth: Truth) -> f64 {
    let mut b = f64::INFINITY;
    for (cores, cpus) in [("6-8", 3), ("6-9", 4), ("", 10)] {
        for be in ["cpu", "gpu"] {
            for t in 1..=cpus {
                for tb in 1..=cpus {
                    for ub in [64, 128, 256, 512] {
                        for fa in ["on", "off"] {
                            b = b.min(turn(truth, &json!({"backend": be, "cores": cores, "threads": t, "tb": tb, "ub": ub, "fa": fa})));
                        }
                    }
                }
            }
        }
    }
    b
}

#[test]
fn finds_the_best_setup_and_stays_out_of_the_flash_attention_trap() {
    let top = best(s26);
    for seed in 0..40 {
        let mut l = Lab::new(0.02, seed);
        let r = l.go(ask(json!({"backend": "cpu", "threads": 4, "fa": "auto"})));
        assert_eq!(r["verdict"], "faster", "{r:#}");
        let set = &r["best"]["set"];
        assert_eq!((set["backend"].as_str(), set["fa"].as_str()), (Some("gpu"), Some("off")), "seed {seed}: {set}");
        let t = turn(s26, set);
        assert!(t <= top * 1.06, "seed {seed}: {t:.2} s against the best {top:.2} s: {set}");
        assert!(l.loads <= 24, "the model was loaded {} times for {} tests", l.loads, l.tests);
    }
}

#[test]
fn finds_what_the_owner_measured_on_his_phone() {
    for seed in 0..40 {
        // a build without a GPU: cores 6-9 with 4 threads, as in his table 3
        let mut a = ask(json!({"backend": "cpu", "threads": 3, "cores": "6-8"}));
        a["phone"]["gpu"] = json!(false);
        let r = Lab::new(0.03, seed).go(a);
        let s = &r["best"]["set"];
        assert_eq!((r["verdict"].as_str(), s["cores"].as_str(), s["threads"].as_u64()), (Some("faster"), Some("6-9"), Some(4)), "seed {seed}: {s}");
        // with the GPU the two are alike, and his own choice is taken
        let r = Lab::new(0.003, seed).go(ask(json!({"backend": "cpu", "threads": 3, "cores": "6-8"})));
        let s = &r["best"]["set"];
        assert_eq!(
            (s["backend"].as_str(), s["fa"].as_str(), s["cores"].as_str(), s["threads"].as_u64()),
            (Some("gpu"), Some("off"), Some("6-9"), Some(4)),
            "seed {seed}: {s}"
        );
    }
}

#[test]
fn measures_far_more_than_it_loads() {
    let mut l = Lab::new(0.01, 3);
    l.go(ask(json!({"backend": "gpu", "threads": 4})));
    eprintln!("{} loads, {} tests", l.loads, l.tests);
    assert!(l.tests >= 4 * l.loads, "{} tests in {} loads", l.tests, l.loads);
}

#[test]
fn never_changes_good_settings_for_noise() {
    // the owner already has the best: whatever the noise says, a change would be a lie
    let now = json!({"backend": "gpu", "threads": 4, "cores": "6-9", "ub": 128, "fa": "off"});
    let mut changed = 0;
    for seed in 0..200 {
        let r = Lab::new(0.05, seed).go(ask(now.clone()));
        changed += (r["verdict"] == "faster") as u32;
    }
    assert!(changed <= 6, "changed for nothing {changed} times of 200");
}

#[test]
fn a_value_that_fails_does_not_take_the_others_with_it() {
    let mut l = Lab::new(0.01, 5);
    l.breaks = Some(("ub", 256));
    let r = l.go(ask(json!({"backend": "cpu", "threads": 4})));
    assert_eq!(r["best"]["set"]["backend"], "gpu");
    let ran: Vec<u64> =
        r["table"].as_array().unwrap().iter().filter(|c| c["what"] == "Ubatch" && c["err"] == "").filter_map(|c| c["set"]["ub"].as_u64()).collect();
    assert!(ran.contains(&128) && ran.contains(&512) && !ran.contains(&256), "{ran:?}");
}

#[test]
fn a_gpu_that_does_not_run_leaves_the_cpu() {
    let mut l = Lab::new(0.01, 6);
    l.breaks = Some(("gpu", 0));
    let r = l.go(ask(json!({"backend": "gpu", "threads": 4})));
    assert_eq!((r["verdict"].as_str(), r["best"]["set"]["backend"].as_str()), (Some("faster"), Some("cpu")));
    assert!(r["why"].as_str().unwrap().contains("did not run"), "{}", r["why"]);
}

#[test]
fn nothing_runs_and_nothing_is_changed() {
    let mut a = ask(json!({"backend": "gpu"}));
    for goal in ["all", "speed", "threads", "read"] {
        a.insert("goal".into(), json!(goal));
        let mut l = Lab::new(0.0, 1);
        l.truth = |_, _, _, _, _, _, _, _, _| 0.0;
        let r = l.go(a.clone());
        assert_eq!((r["verdict"].as_str(), r["best"].is_null()), (Some("none"), true), "{goal}");
        assert!(!r["why"].as_str().unwrap().is_empty());
    }
}

#[test]
fn reading_and_writing_get_their_own_threads() {
    let mut a = ask(json!({"backend": "cpu", "threads": 4}));
    a.insert("goal".into(), json!("threads"));
    let r = Lab::new(0.0, 1).go(a);
    let s = &r["best"]["set"];
    // the small cores help reading and hold up writing
    assert_eq!((s["threads"].as_u64(), s["tb"].as_u64()), (Some(4), Some(10)), "{s}");
}

#[test]
fn everything_the_owner_can_switch_on_still_ends_with_a_decision() {
    for (full, more, experts, bins, ctk) in [
        (true, false, 0, json!([]), ""),
        (false, true, 0, json!(["build", "package"]), ""),
        (true, true, 8, json!(["build", "package"]), "q8_0"),
        (false, true, 8, json!([]), ""),
    ] {
        let mut a = ask(json!({"backend": "hybrid", "ngl": 10, "threads": 4, "ctk": ctk}));
        a.insert("full".into(), json!(full));
        a.insert("more".into(), json!(more));
        a["model"]["experts"] = json!(experts);
        a["phone"]["bins"] = bins;
        let r = Lab::new(0.02, 9).go(a);
        assert_eq!(r["verdict"], "faster");
        let c = r["choices"].as_array().unwrap();
        assert!(!c.is_empty() && c.len() <= 12);
        // a quantized KV cache never runs without flash attention
        assert!(ctk.is_empty() || c.iter().all(|c| c["set"]["fa"] == "on"));
    }
}

#[test]
fn the_search_model_only_reads() {
    let mut a = ask(json!({}));
    a.insert("goal".into(), json!("read"));
    let r = Lab::new(0.0, 1).go(a);
    assert!(r["table"].as_array().unwrap().iter().all(|c| c["speed"]["tg"] == 0.0));
    assert_eq!(r["best"]["set"]["backend"], "gpu");
}

#[test]
fn turbo_starts_on_the_cores_that_are_fast_not_on_all_of_them() {
    let base = json!({"op": "start", "phone": phone()});
    let go = |k: &str, v: Value| {
        let mut a = base.as_object().unwrap().clone();
        a.insert(k.into(), v);
        let r = tune::answer(&a).unwrap();
        (r["threads"].as_u64().unwrap(), r["cores"].as_str().unwrap().to_string(), r["from"].as_str().unwrap().to_string())
    };
    assert_eq!(go("x", Value::Null), (4, "6-9".into(), "the phone's big cores".into()));
    assert_eq!(go("chip", json!("s5e9965 s5e9965 erd9965 samsung | Samsung Xclipse 960")), (4, "6-9".into(), "published for this chip".into()));
    assert_eq!(go("known", json!([{"set": {"threads": "2", "cores": "8-9"}}])), (2, "8-9".into(), "measured on this phone".into()));
}

#[test]
fn a_chip_is_found_by_its_model_or_its_gpu() {
    use tune::phone::chip;
    let id = |w: &str| chip(w).map(|c| c["id"].as_str().unwrap().to_string()).unwrap_or_default();
    for (words, want) in [
        ("s5e9965 samsungexynos2600 erd9965", "exynos2600"),
        ("| Samsung Xclipse 960", "exynos2600"),
        ("Exynos2400", "exynos2400"),
        ("SM8750 | Adreno (TM) 830", "sd8elite"),
        ("adreno 750", "sd8gen3"),
        ("MT6991 | Mali-G925-Immortalis", "d9400"),
        ("Immortalis-G925", "d9400"),
        ("unknown | unknown", ""),
        ("", ""),
    ] {
        assert_eq!(id(words), want, "{words}");
    }
    // the table's patterns use only what finds() reads
    let t: Value = serde_json::from_str(include_str!("../../../hardware/cpu-clusters/conf/soc-presets.json")).unwrap();
    for c in t["list"].as_array().unwrap() {
        let m = c["match"].as_str().unwrap();
        let mut rest = m.replace(" ?", "");
        while let Some(i) = rest.find(".{0,") {
            let j = i + rest[i..].find('}').unwrap();
            rest.replace_range(i..=j, "");
        }
        assert!(rest.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || " |".contains(c)), "{m}");
    }
}

#[test]
fn what_is_published_is_taken_only_as_far_as_this_build_runs_it() {
    use tune::phone::{published, table_layers, Phone};
    use tune::set::{Place, Set};
    let elite = json!({"backend": ["opencl", "s"], "ngl": ["99", "s"], "threads": ["4", "s"], "cpumask": ["0xf", "s"], "fa": ["off", "s"], "cpu": {"threads": ["6", "s"], "cpumask": ["0x3f", "s"]}});
    let mut p = Phone { gpu: true, ..Phone::default() };
    let s = published(&elite, &p, &Set::default()).unwrap();
    assert_eq!((s.place, s.threads, s.cores.len(), s.fa), (Place::Cpu, 6, 6, None));
    p.opencl = true;
    let s = published(&elite, &p, &Set::default()).unwrap();
    assert_eq!((s.place, s.threads, s.cores.len(), s.fa), (Place::Gpu, 4, 4, Some(false)));
    let old = json!({"backend": ["gpu", "s"], "ub": ["64", "s"], "ubUntil": 10829});
    p.build = 10000;
    assert_eq!(published(&old, &p, &Set::default()).unwrap().ub, 64);
    p.build = 11000;
    assert_eq!(published(&old, &p, &Set::default()).unwrap().ub, 0);
    assert_eq!(table_layers("Qwen2.5-7B-Instruct-Q4_K_M.gguf", false, 28), Some(16));
    assert_eq!(table_layers("Llama-3.1-8B-Q4_K_M.gguf", false, 32), Some(12));
    assert_eq!(table_layers("Qwen3.5-2B-Q4_K_M.gguf", false, 24), None);
    assert_eq!(table_layers("Qwen2.5-13B-Q4.gguf", false, 40), None);
}
