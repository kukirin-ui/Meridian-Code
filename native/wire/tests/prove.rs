//! The runner as Termux runs it: an order on its input, a line for each try.
use serde_json::{json, Value};
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

struct Home(PathBuf);
impl Home {
    fn new(n: &str) -> Home {
        let p = std::env::temp_dir().join(format!("prove-{n}-{}", std::process::id()));
        std::fs::create_dir_all(&p).unwrap();
        Home(p)
    }
    fn start(&self, o: &Value) -> std::process::Child {
        let mut c =
            Command::new(env!("CARGO_BIN_EXE_meridian-wire")).arg("prove").env("HOME", &self.0).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        c.stdin.take().unwrap().write_all(o.to_string().as_bytes()).unwrap();
        c
    }
    fn go(&self, o: Value) -> (Vec<Value>, String) {
        let r: Output = self.start(&o).wait_with_output().unwrap();
        let t = String::from_utf8(r.stdout).unwrap();
        let mut v: Vec<Value> = t.lines().filter_map(|l| l.strip_prefix("__MSBk_TRY__")).map(|l| serde_json::from_str(l).unwrap()).collect();
        v.sort_by_key(|x| x["n"].as_u64());
        (v, t)
    }
    fn left(&self) -> usize {
        std::fs::read_dir(self.0.join("meridian-sandbox/gen")).map_or(0, Iterator::count)
    }
}
impl Drop for Home {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn text(v: &Value) -> String {
    let (mut o, mut n, mut k) = (vec![], 0u32, 0);
    for c in v.as_str().unwrap().bytes().filter(|c| *c != b'=') {
        let d = match c {
            b'A'..=b'Z' => c - 65,
            b'a'..=b'z' => c - 71,
            b'0'..=b'9' => c + 4,
            b'+' => 62,
            _ => 63,
        };
        n = n << 6 | u32::from(d);
        k += 6;
        if k >= 8 {
            k -= 8;
            o.push((n >> k & 255) as u8);
        }
    }
    String::from_utf8(o).unwrap()
}
fn order(more: Value) -> Value {
    let mut o = json!({ "key": "k", "id": "t1", "cmd": "sh main.sh", "runS": 10 });
    o.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    o
}

#[test]
fn one_program_gives_its_output_its_error_its_code_and_leaves_nothing() {
    let h = Home::new("one");
    let (v, t) = h.go(order(
        json!({ "files": [{ "path": "main.sh", "text": "cat sub/a.txt; echo bad >&2; pwd > $TMPDIR/x; exit 4" }, { "path": "sub/a.txt", "text": "č€\n" }] }),
    ));
    assert_eq!(
        (v.len(), text(&v[0]["out"]).as_str(), text(&v[0]["err"]).as_str(), &v[0]["exit"], &v[0]["phase"]),
        (1, "č€\n", "bad\n", &json!(4), &json!("run"))
    );
    assert!(t.ends_with("__MSBk_DONE__\n") && v[0]["pass"] == json!(false) && v[0]["peakKb"].as_u64() > Some(100));
    assert_eq!(h.left(), 0);
}

#[test]
fn the_first_try_that_passes_ends_the_rest() {
    let h = Home::new("race");
    let t = |s: &str| json!([{ "path": "main.sh", "text": s }]);
    let t0 = Instant::now();
    let (v, _) = h.go(order(
        json!({ "files": [{ "path": "main.sh", "text": "echo broken" }, { "path": "in.txt", "text": "41" }], "want": "42\n", "judge": true, "atOnce": 3,
        "tries": [t("echo 40"), t("sleep 30; echo 42"), t("echo $(( $(cat in.txt) + 1 ))"), t("sleep 0.05; echo late"), t("echo never")] }),
    ));
    let won: Vec<_> = v.iter().filter(|x| x["pass"] == json!(true)).map(|x| x["n"].clone()).collect();
    assert_eq!(won, vec![json!(2)]);
    assert!(!v.iter().any(|x| x["n"] == json!(1)), "the sleeping one gives no answer: {v:?}");
    assert!(t0.elapsed() < Duration::from_secs(8));
    assert_eq!(h.left(), 0);
}

#[test]
fn right_words_with_a_bad_exit_or_a_byte_too_many_do_not_pass_and_a_test_case_passes_by_its_exit() {
    let h = Home::new("judge");
    let f = json!([{ "path": "main.sh", "text": "" }]);
    let t = |s: &str| json!([{ "path": "main.sh", "text": s }]);
    let (v, _) = h.go(order(json!({ "files": f, "want": "ok\n", "judge": true, "tries": [t("echo ok; exit 1"), t("echo ok; echo"), t("printf ok")] })));
    assert!(v.len() == 3 && v.iter().all(|x| x["pass"] == json!(false)));
    let (v, _) = h.go(order(json!({ "files": f, "judge": true, "tries": [t("echo anything")] })));
    assert_eq!(v[0]["pass"], json!(true));
}

#[test]
fn a_build_that_fails_says_what_the_compiler_said_and_nothing_runs() {
    let h = Home::new("build");
    let (v, _) = h.go(order(json!({ "files": [{ "path": "main.sh", "text": "echo ran" }], "build": "echo 'main.c:1: error'; exit 2" })));
    assert_eq!(
        (&v[0]["phase"], &v[0]["exit"], text(&v[0]["err"]).as_str(), text(&v[0]["out"]).as_str()),
        (&json!("build"), &json!(2), "main.c:1: error\n", "")
    );
}

#[test]
fn a_program_past_its_time_is_ended_with_its_children() {
    let h = Home::new("late");
    let mark = h.0.join("alive");
    let t0 = Instant::now();
    let (v, _) =
        h.go(order(json!({ "runS": 1, "files": [{ "path": "main.sh", "text": format!("echo begun; (sleep 3; echo x > '{}') & sleep 60", mark.display()) }] })));
    assert_eq!((&v[0]["timedOut"], &v[0]["exit"], text(&v[0]["out"]).as_str()), (&json!(true), &json!(124), "begun\n"));
    assert!(t0.elapsed() < Duration::from_secs(8));
    std::thread::sleep(Duration::from_millis(2600));
    assert!(!mark.exists(), "a child went on after its time");
}

#[test]
fn a_flood_and_a_long_error_are_kept_in_part_and_said() {
    let h = Home::new("flood");
    let (v, _) = h.go(order(json!({ "outCap": 100, "errCap": 300, "files": [{ "path": "main.sh", "text": "head -c 200000 /dev/zero | tr '\\0' x; echo first >&2; head -c 90000 /dev/zero | tr '\\0' y >&2; echo last >&2" }] })));
    let e = text(&v[0]["err"]);
    assert_eq!((&v[0]["cut"], v[0]["outBytes"].as_u64(), text(&v[0]["out"]).len()), (&json!(true), Some(200_000), 100));
    assert!(e.starts_with("first\n") && e.contains("[... stderr cut ...]") && e.ends_with("last\n") && e.len() < 400);
}

#[test]
fn many_answers_together_stay_under_what_core_keeps() {
    let h = Home::new("room");
    let t = json!([{ "path": "main.sh", "text": "head -c 20000 /dev/zero | tr '\\0' x; head -c 9000 /dev/zero | tr '\\0' y >&2" }]);
    let (v, all) = h.go(order(json!({ "files": t, "tries": vec![t.clone(); 8], "atOnce": 4, "errCap": 900, "want": "", "judge": true })));
    assert!(v.len() == 8 && v.iter().all(|x| x["cut"] == json!(true)));
    assert!(all.len() < 40_000, "{}", all.len());
}

#[test]
fn a_stop_ends_what_runs_and_wipes_its_folder() {
    let h = Home::new("stop");
    let c = h.start(&order(json!({ "files": [{ "path": "main.sh", "text": "trap '' TERM; while :; do sleep 0.1; done" }] })));
    let t0 = Instant::now();
    while h.left() == 0 {
        assert!(t0.elapsed() < Duration::from_secs(5));
        std::thread::sleep(Duration::from_millis(10));
    }
    std::thread::sleep(Duration::from_millis(100));
    Command::new("kill").arg(c.id().to_string()).status().unwrap();
    let r = c.wait_with_output().unwrap();
    assert_eq!((r.status.code(), h.left()), (Some(130), 0));
    assert!(!String::from_utf8_lossy(&r.stdout).contains("DONE"));
}

#[test]
fn a_path_out_of_the_folder_is_refused() {
    let h = Home::new("path");
    for p in ["../x", "/etc/x", "a b", ""] {
        let (v, t) = h.go(order(json!({ "files": [{ "path": p, "text": "" }] })));
        assert!(v.is_empty() && t.contains("refused path"), "{p}: {t}");
    }
}
