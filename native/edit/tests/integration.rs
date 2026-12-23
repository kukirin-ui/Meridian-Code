use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::{json, Value};

static COUNTER: AtomicU64 = AtomicU64::new(1);

struct TempProj {
    dir: PathBuf,
}

impl TempProj {
    fn new(tag: &str) -> Self {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "meridian-edit-test-{}-{}-{}",
            tag,
            std::process::id(),
            id
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Self { dir }
    }

    fn write(&self, rel: &str, contents: &str) -> PathBuf {
        let full = self.dir.join(rel);
        if let Some(p) = full.parent() {
            fs::create_dir_all(p).unwrap();
        }
        fs::write(&full, contents).unwrap();
        full
    }

    fn read(&self, rel: &str) -> String {
        fs::read_to_string(self.dir.join(rel)).unwrap()
    }

    fn root_str(&self) -> String {
        self.dir.to_string_lossy().into_owned()
    }
}

impl Drop for TempProj {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

fn run_edit(op: &str, args: Value) -> Value {
    edit::run(op, &args)
}

#[test]
fn step1_exact_match() {
    let p = TempProj::new("exact");
    p.write(
        "app.py",
        "def greet(name):\n    msg = 'hello ' + name\n    return msg\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "app.py",
                "search": "    msg = 'hello ' + name",
                "replace": "    msg = 'hi ' + name"
            }]
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["how"], "exact");
    assert_eq!(res["files"][0]["similarity"], 1.0);
    assert_eq!(res["files"][0]["start_line"], 2);
    assert_eq!(res["files"][0]["end_line"], 2);
    assert!(p.read("app.py").contains("msg = 'hi ' + name"));
}

#[test]
fn step2_trailing_spaces_and_crlf_preserved() {
    let p = TempProj::new("trailing");
    p.write(
        "win.js",
        "function calc(x) {\r\n    const y = x + 1;   \r\n    return y;\r\n}\r\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "win.js",
                "search": "function calc(x) {\n    const y = x + 1;\n    return y;\n}",
                "replace": "function calc(x) {\n    const y = x + 2;\n    return y;\n}"
            }]
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["how"], "trailing");
    let after = p.read("win.js");
    assert_eq!(
        after,
        "function calc(x) {\r\n    const y = x + 2;\r\n    return y;\r\n}\r\n"
    );
}

#[test]
fn step3_common_indentation_shift_and_tabs_for_spaces() {
    let p = TempProj::new("indent");
    p.write(
        "mod.rs",
        "pub fn outer() {\n    if true {\n        let total = 10;\n        let bonus = 5;\n        println!(\"{}\", total + bonus);\n    }\n}\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "mod.rs",
                "search": "if true {\n\tlet total = 10;\n\tlet bonus = 5;\n\tprintln!(\"{}\", total + bonus);\n}",
                "replace": "if true {\n\tlet total = 20;\n\tlet bonus = 5;\n\tprintln!(\"{}\", total + bonus);\n}"
            }]
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["how"], "indent");
    let after = p.read("mod.rs");
    assert!(after.contains("    if true {\n        let total = 20;\n"));
    assert!(!after.contains('\t'));
}

#[test]
fn step4_blank_lines_more_or_fewer() {
    let p = TempProj::new("blank");
    p.write(
        "calc.py",
        "def compute(a, b):\n    x = a * 2\n\n    y = b * 3\n\n    return x + y\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "calc.py",
                "search": "def compute(a, b):\n    x = a * 2\n    y = b * 3\n    return x + y",
                "replace": "def compute(a, b):\n    x = a * 4\n    y = b * 3\n    return x + y"
            }]
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["how"], "blank");
    assert_eq!(res["files"][0]["start_line"], 1);
    assert_eq!(res["files"][0]["end_line"], 6);
    assert!(p.read("calc.py").contains("x = a * 4"));
}

#[test]
fn step5_ellipsis_preserves_middle_lines() {
    let p = TempProj::new("ellipsis");
    p.write(
        "worker.js",
        "function runJob(cfg) {\n  const start = Date.now();\n  const a = cfg.alpha;\n  const b = cfg.beta;\n  const c = a + b;\n  return c - start;\n}\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "worker.js",
                "search": "function runJob(cfg) {\n  const start = Date.now();\n  ...\n  return c - start;\n}",
                "replace": "function runJob(cfg) {\n  const start = performance.now();\n  ...\n  return c + start;\n}"
            }]
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["how"], "ellipsis");
    let after = p.read("worker.js");
    assert!(after.contains("  const a = cfg.alpha;\n  const b = cfg.beta;\n  const c = a + b;\n"));
    assert!(after.contains("  const start = performance.now();\n"));
    assert!(after.contains("  return c + start;\n"));
}

#[test]
fn step6_fuzzy_matches_when_clearly_best_and_above_090() {
    let p = TempProj::new("fuzzy");
    p.write(
        "service.js",
        "function loadProfile(userId, options) {\n  const cleanId = String(userId || '').trim();\n  if (!cleanId) return null;\n  const record = fetchUserRecord(cleanId, options);\n  return formatProfileRecord(record);\n}\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "service.js",
                "search": "function loadProfile(userId, options) {\n  const cleanId = String(userId || '').trim();\n  if (!cleanId) return null;\n  const record = fetchAccountRecord(cleanId, options);\n  return formatProfileRecord(record);\n}",
                "replace": "function loadProfile(userId, options) {\n  const cleanId = String(userId || '').trim();\n  if (!cleanId) return null;\n  const record = fetchUserRecord(cleanId, options);\n  return formatProfileRecord(record, true);\n}"
            }]
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["how"], "fuzzy");
    assert!(res["files"][0]["similarity"].as_f64().unwrap() >= 0.90);
    assert!(p.read("service.js").contains("formatProfileRecord(record, true)"));
}

#[test]
fn refuses_equally_near_two_places_and_returns_nearest() {
    let p = TempProj::new("tie");
    p.write(
        "dup.js",
        "function handleAlpha(input) {\n  const normalized = String(input).trim();\n  const checked = validatePayload(normalized);\n  return submitPayload(checked, 'alpha');\n}\n\nfunction handleBeta(input) {\n  const normalized = String(input).trim();\n  const checked = validatePayload(normalized);\n  return submitPayload(checked, 'beta');\n}\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "dup.js",
                "search": "function handleGamma(input) {\n  const normalized = String(input).trim();\n  const checked = validatePayload(normalized);\n  return submitPayload(checked, 'gamma');\n}",
                "replace": "function handleGamma(input) { return null; }"
            }]
        }),
    );

    assert_eq!(res["ok"], false, "tie must be refused: {res}");
    assert!(res["why"].as_str().unwrap().len() > 10);
    let nearest = res["nearest"].as_array().unwrap();
    assert!(nearest.len() >= 2, "expected at least 2 nearest hints: {res}");
    assert_eq!(nearest[0]["path"], "dup.js");
}

#[test]
fn unified_diff_patch_multi_hunk_and_new_file() {
    let p = TempProj::new("patch");
    p.write("a.txt", "line1\nline2\nline3\nline4\nline5\nline6\n");

    let patch = "--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n line1\n-line2\n+line2_updated\n line3\n@@ -4,3 +4,3 @@\n line4\n-line5\n+line5_updated\n line6\n--- /dev/null\n+++ b/sub/new.txt\n@@ -0,0 +1,2 @@\n+hello\n+world\n";

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "patch": patch
        }),
    );

    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(
        p.read("a.txt"),
        "line1\nline2_updated\nline3\nline4\nline5_updated\nline6\n"
    );
    assert_eq!(p.read("sub/new.txt"), "hello\nworld\n");
}

#[test]
fn dry_run_and_atomic_all_or_none() {
    let p = TempProj::new("atomic");
    p.write("one.js", "const a = 1;\n");
    p.write("two.js", "const b = 2;\n");

    let dry_res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "dry": true,
            "edits": [{ "path": "one.js", "search": "const a = 1;", "replace": "const a = 9;" }]
        }),
    );
    assert_eq!(dry_res["ok"], true);
    assert_eq!(p.read("one.js"), "const a = 1;\n");

    let fail_res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [
                { "path": "one.js", "search": "const a = 1;", "replace": "const a = 9;" },
                { "path": "two.js", "search": "nonexistent line", "replace": "const b = 9;" }
            ]
        }),
    );
    assert_eq!(fail_res["ok"], false);
    assert_eq!(p.read("one.js"), "const a = 1;\n");
    assert_eq!(p.read("two.js"), "const b = 2;\n");
}

#[test]
fn check_twelve_languages_and_refuses_breaking_whole_file() {
    let p = TempProj::new("check");
    let samples = [
        ("a.py", "def f(x):\n    s = \"\"\"hello (unclosed in str\"\"\"\n    return (x + 1)\n"),
        ("a.js", "const re = /[a-z(]/g;\nconst s = `hi ${fn(1)}`;\nfunction fn(x) { return x; }\n"),
        ("a.ts", "export function add(a: number, b: number): number { return a + b; }\n"),
        ("a.java", "class A { String s = \"\"\"(\"\"\"; int f() { return 1; } }\n"),
        ("a.kt", "/* outer /* nested */ still comment */\nfun f(): Int { return 1 }\n"),
        ("a.c", "int main(void) { /* ( */ return 0; }\n"),
        ("a.cpp", "auto s = R\"raw((not a bracket)raw\";\nint main() { return 0; }\n"),
        ("a.rs", "fn f<'a>(s: &'a str) -> char { let _ = r#\"(\"#; 'x' }\n"),
        ("a.go", "package main\nfunc f() string { return `(` }\n"),
        ("a.sh", "case $1 in\n  foo) echo 'ok' ;;\nesac\ncat <<EOF\n(\nEOF\n"),
        ("a.lua", "--[[ unclosed ( in comment ]]\nlocal s = [=[ [ ]=]\nfunction f() return (1) end\n"),
        ("a.rb", "=begin\n(\n=end\ndef f(x)\n  return (x + 1)\nend\n"),
    ];
    let mut paths = Vec::new();
    for (name, body) in samples {
        p.write(name, body);
        paths.push(name);
    }

    let check_res = run_edit("check", json!({ "root": p.root_str(), "files": paths }));
    assert_eq!(check_res["ok"], true, "check: {check_res}");
    for f in check_res["files"].as_array().unwrap() {
        assert_eq!(f["whole"], true, "expected whole for {}", f);
    }

    let break_res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "a.js",
                "search": "function fn(x) { return x; }",
                "replace": "function fn(x) { return x;"
            }]
        }),
    );
    assert_eq!(break_res["ok"], false, "breaking edit must be refused: {break_res}");
    assert!(break_res["why"].as_str().unwrap().contains("breaks"));
    assert!(p.read("a.js").contains("function fn(x) { return x; }"));

    p.write("broken.js", "function bad() {\n  return 1;\n");
    let fix_res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "broken.js",
                "search": "  return 1;",
                "replace": "  return 1;\n}"
            }]
        }),
    );
    assert_eq!(fix_res["ok"], true, "fixing already-broken file should succeed: {fix_res}");
}

#[test]
fn undo_restores_and_refuses_after_external_change() {
    let p = TempProj::new("undo");
    let orig = "const version = 1;\n";
    p.write("v.js", orig);

    let applied = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{ "path": "v.js", "search": "const version = 1;", "replace": "const version = 2;" }]
        }),
    );
    assert_eq!(applied["ok"], true);
    let id = applied["id"].as_str().unwrap().to_string();
    assert_eq!(p.read("v.js"), "const version = 2;\n");

    let undone = run_edit("undo", json!({ "root": p.root_str(), "id": id }));
    assert_eq!(undone["ok"], true, "undo failed: {undone}");
    assert_eq!(p.read("v.js"), orig);

    let applied2 = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{ "path": "v.js", "search": "const version = 1;", "replace": "const version = 3;" }]
        }),
    );
    let id2 = applied2["id"].as_str().unwrap().to_string();
    p.write("v.js", "const version = 999;\n");

    let refused = run_edit("undo", json!({ "root": p.root_str(), "id": id2 }));
    assert_eq!(refused["ok"], false, "tampered undo must refuse: {refused}");
    assert_eq!(p.read("v.js"), "const version = 999;\n");
}

#[test]
fn safety_git_symlink_escape_4mb_and_permissions() {
    let p = TempProj::new("safety");
    p.write(".git/config", "[core]\n");
    let git_res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{ "path": ".git/config", "search": "[core]", "replace": "[evil]" }]
        }),
    );
    assert_eq!(git_res["ok"], false);
    assert!(git_res["why"].as_str().unwrap().contains(".git"));

    let outside = std::env::temp_dir().join(format!("meridian-edit-outside-{}.txt", std::process::id()));
    fs::write(&outside, "secret\n").unwrap();
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&outside, p.dir.join("escape.txt")).unwrap();
        let esc_res = run_edit(
            "apply",
            json!({
                "root": p.root_str(),
                "edits": [{ "path": "escape.txt", "search": "secret", "replace": "pwned" }]
            }),
        );
        assert_eq!(esc_res["ok"], false);
        assert!(esc_res["why"].as_str().unwrap().contains("escapes root"));
    }
    let _ = fs::remove_file(&outside);

    let big = "a".repeat(4 * 1024 * 1024 + 10);
    p.write("big.txt", &big);
    let big_res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{ "path": "big.txt", "search": "aaaa", "replace": "bbbb" }]
        }),
    );
    assert_eq!(big_res["ok"], false);
    assert!(big_res["why"].as_str().unwrap().contains("4 MB"));

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let script = p.write("run.sh", "#!/bin/sh\necho hi\n");
        fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
        let perm_res = run_edit(
            "apply",
            json!({
                "root": p.root_str(),
                "edits": [{ "path": "run.sh", "search": "echo hi", "replace": "echo bye" }]
            }),
        );
        assert_eq!(perm_res["ok"], true, "perm_res: {perm_res}");
        let mode = fs::metadata(&script).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o755, "permissions were not preserved");
    }
}

#[test]
fn cli_never_panics_on_bad_json_or_unknown_op() {
    let bin = env!("CARGO_BIN_EXE_meridian-edit");

    let run_bin = |args: &[&str], stdin_data: &str| -> Value {
        let mut child = Command::new(bin)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let _ = child
            .stdin
            .as_mut()
            .unwrap()
            .write_all(stdin_data.as_bytes());
        let out = child.wait_with_output().unwrap();
        assert!(out.status.success(), "CLI should exit cleanly without panic");
        serde_json::from_slice(&out.stdout).expect("CLI must emit valid JSON")
    };

    let v1 = run_bin(&["apply"], "{not valid json");
    assert_eq!(v1["ok"], false);

    let v2 = run_bin(&["nonexistent_op"], "{}");
    assert_eq!(v2["ok"], false);

    let v3 = run_bin(&[], "{}");
    assert_eq!(v3["ok"], false);
}

#[test]
fn refuses_exact_duplicate_and_returns_nearest() {
    let p = TempProj::new("exact_dup");
    p.write(
        "dup.py",
        "def a():\n    return 42\n\ndef b():\n    return 42\n",
    );

    let res = run_edit(
        "apply",
        json!({
            "root": p.root_str(),
            "edits": [{
                "path": "dup.py",
                "search": "    return 42",
                "replace": "    return 99"
            }]
        }),
    );

    assert_eq!(res["ok"], false, "duplicate must be refused: {res}");
    assert!(res["why"].as_str().unwrap().contains("2 places"));
    let nearest = res["nearest"].as_array().unwrap();
    assert_eq!(nearest.len(), 2);
}

#[test]
fn a_slip_in_the_search_never_reaches_the_file() {
    let p = TempProj::new("slip");
    let file = "fn start(port: u16) {\n    let limit = 50;\n    lock();\n    open(port, limit);\n    say(\"ready\");\n    done();\n}\n";
    p.write("a.rs", file);
    let go = |search: &str, replace: &str| run_edit("apply", json!({ "root": p.root_str(), "edits": [{ "path": "a.rs", "search": search, "replace": replace }] }));
    // 57 for 50, and lock() left out; the wish is another word
    let r = go(
        "    let limit = 57;\n    open(port, limit);\n    say(\"ready\");\n    done();\n}",
        "    let limit = 57;\n    open(port, limit);\n    say(\"open\");\n    done();\n}",
    );
    assert_eq!((r["ok"].as_bool(), r["files"][0]["how"].as_str()), (Some(true), Some("fuzzy")), "{r}");
    assert_eq!(p.read("a.rs"), file.replace("ready", "open"));
    // the wish is that very number: refused, with what the file really has
    let r = go("    let limit = 57;\n    lock();\n    open(port, limit);", "    let limit = 60;\n    lock();\n    open(port, limit);");
    assert_eq!(r["ok"], false, "{r}");
    assert!(r["why"].as_str().unwrap().contains("where the file has \"let limit = 50;\""), "{r}");
    assert_eq!(p.read("a.rs"), file.replace("ready", "open"));
}

#[test]
fn check_false_leaves_the_syntax_to_the_asker() {
    let p = TempProj::new("nocheck");
    p.write("a.sh", "f() {\n  echo one\n}\n");
    let mut q = json!({ "root": p.root_str(), "edits": [{ "path": "a.sh", "search": "  echo one", "replace": "  case $1 in a) echo one;; esac" }] });
    assert_eq!(run_edit("apply", q.clone())["ok"], false);
    q["check"] = json!(false);
    assert_eq!(run_edit("apply", q)["ok"], true);
}
