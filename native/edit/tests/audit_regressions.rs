use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

use serde_json::{json, Value};

static COUNTER: AtomicU64 = AtomicU64::new(1);

struct TempProj {
    dir: PathBuf,
    home: PathBuf,
}

impl TempProj {
    fn new(tag: &str) -> Self {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let base = std::env::temp_dir().join(format!("meridian-edit-audit-{}-{}-{}", tag, std::process::id(), id));
        let _ = fs::remove_dir_all(&base);
        let dir = base.join("proj");
        let home = base.join("home");
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(&home).unwrap();
        Self { dir, home }
    }

    fn write(&self, rel: &str, contents: &[u8]) -> PathBuf {
        let full = self.dir.join(rel);
        if let Some(p) = full.parent() {
            fs::create_dir_all(p).unwrap();
        }
        fs::write(&full, contents).unwrap();
        full
    }

    fn read_bytes(&self, rel: &str) -> Vec<u8> {
        fs::read(self.dir.join(rel)).unwrap()
    }

    fn read(&self, rel: &str) -> String {
        fs::read_to_string(self.dir.join(rel)).unwrap()
    }

    fn root_str(&self) -> String {
        self.dir.to_string_lossy().into_owned()
    }

    fn run_bin(&self, op: &str, input: &Value) -> Value {
        let bin = env!("CARGO_BIN_EXE_meridian-edit");
        let mut child = Command::new(bin).arg(op).env("HOME", &self.home).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        {
            let stdin = child.stdin.as_mut().unwrap();
            stdin.write_all(input.to_string().as_bytes()).unwrap();
        }
        let out = child.wait_with_output().unwrap();
        assert!(out.status.success(), "stderr: {}", String::from_utf8_lossy(&out.stderr));
        serde_json::from_slice(&out.stdout).unwrap()
    }
}

impl Drop for TempProj {
    fn drop(&mut self) {
        if let Some(base) = self.dir.parent() {
            let _ = fs::remove_dir_all(base);
        }
    }
}

// Point 1: patch.rs breaks off on "--- " or "+++ " inside a hunk, and handling wrong counts.
#[test]
fn p01_patch_double_dash_comment_and_double_plus_in_hunk() {
    let p = TempProj::new("p01");
    p.write("q.sql", b"SELECT 1;\n-- a comment\nSELECT 2;\n");

    let patch = "\
--- a/q.sql
+++ b/q.sql
@@ -1,3 +1,3 @@
 SELECT 1;
--- a comment
+++ counter
 SELECT 2;
";
    let parsed = edit::patch::parse_unified_diff(patch).expect("valid hunk must parse");
    assert_eq!(parsed.len(), 1, "expected 1 hunk, got: {parsed:?}");
    assert_eq!(parsed[0].search, "SELECT 1;\n-- a comment\nSELECT 2;");
    assert_eq!(parsed[0].replace, "SELECT 1;\n++ counter\nSELECT 2;");

    let res = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": patch, "check": false }));
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(p.read("q.sql"), "SELECT 1;\n++ counter\nSELECT 2;\n");

    // Undercounted header with unambiguous lines is still readable without doubt.
    let undercounted = "\
--- a/q.sql
+++ b/q.sql
@@ -1,1 +1,1 @@
 SELECT 1;
-++ counter
+-- fixed
 SELECT 2;
";
    let parsed_under = edit::patch::parse_unified_diff(undercounted).expect("unambiguous undercounted hunk should parse");
    assert_eq!(parsed_under[0].search, "SELECT 1;\n++ counter\nSELECT 2;");
    assert_eq!(parsed_under[0].replace, "SELECT 1;\n-- fixed\nSELECT 2;");

    // Ambiguous "--- " after declared hunk count must be refused in plain words.
    let ambiguous = "\
--- a/q.sql
+++ b/q.sql
@@ -1,1 +1,1 @@
 SELECT 1;
--- stray comment after declared count
";
    let err = edit::patch::parse_unified_diff(ambiguous).unwrap_err();
    assert!(!err.is_empty(), "expected refusal for ambiguous line after declared count");
}

// Point 3: restore_snapshot ignores failed removal of a new file, deletes record, and cannot resume.
#[cfg(unix)]
#[test]
fn p03_undo_failed_removal_keeps_record_and_can_resume() {
    use std::os::unix::fs::PermissionsExt;

    let p = TempProj::new("p03");
    p.write("a.txt", b"old-a\n");
    fs::create_dir_all(p.dir.join("sub")).unwrap();

    let patch = "\
--- a/a.txt
+++ b/a.txt
@@ -1,1 +1,1 @@
-old-a
+new-a
--- /dev/null
+++ b/sub/new.txt
@@ -0,0 +1,1 @@
+created
";
    let res = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": patch, "check": false }));
    assert_eq!(res["ok"], true, "apply res: {res}");
    let undo_id = res["id"].as_str().unwrap().to_string();
    assert_eq!(p.read("a.txt"), "new-a\n");
    assert_eq!(p.read("sub/new.txt"), "created\n");

    // Make sub/ read-only so removing sub/new.txt fails with EACCES while reading still works.
    fs::set_permissions(p.dir.join("sub"), fs::Permissions::from_mode(0o555)).unwrap();

    if fs::write(p.dir.join("sub/probe"), b"x").is_ok() {
        fs::set_permissions(p.dir.join("sub"), fs::Permissions::from_mode(0o755)).unwrap();
        eprintln!("root may write everywhere: this one needs another user");
        return;
    }
    let undo1 = p.run_bin("undo", &json!({ "root": p.root_str(), "id": undo_id }));
    // Restore permissions immediately so Drop can always clean up.
    fs::set_permissions(p.dir.join("sub"), fs::Permissions::from_mode(0o755)).unwrap();

    assert_eq!(undo1["ok"], false, "undo must fail when new file cannot be removed: {undo1}");
    assert!(p.dir.join("sub/new.txt").exists(), "sub/new.txt should still exist after failed removal");

    // Now that sub/ is writable again, re-running undo with the same id must succeed and finish cleanup.
    let undo2 = p.run_bin("undo", &json!({ "root": p.root_str(), "id": undo_id }));
    assert_eq!(undo2["ok"], true, "second undo after fixing permissions must succeed: {undo2}");
    assert_eq!(p.read("a.txt"), "old-a\n");
    assert!(!p.dir.join("sub/new.txt").exists(), "sub/new.txt must be removed on resumed undo");

    // A third undo must refuse because the record is now gone.
    let undo3 = p.run_bin("undo", &json!({ "root": p.root_str(), "id": undo_id }));
    assert_eq!(undo3["ok"], false, "undo after completion must refuse: {undo3}");
}

// Point 4: new file size limit, trailing newline proof, and "\ No newline at end of file".
#[test]
fn p04_new_file_size_limit_and_no_eof_newline() {
    let p = TempProj::new("p04");

    // 4a) New file over 4 MB must be refused.
    let big_line = "x".repeat(4 * 1024 * 1024 + 100);
    let big_patch = format!("--- /dev/null\n+++ b/huge.txt\n@@ -0,0 +1,1 @@\n+{big_line}\n");
    let res = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": big_patch, "check": false }));
    assert_eq!(res["ok"], false, "new file > 4MB must be refused: {res}");
    assert!(!p.dir.join("huge.txt").exists());

    // 4b) Proof on ["a", ""]: two lines ("a\n" + "\n") IS "a\n\n" (Claude is right).
    let two_lines_patch = "--- /dev/null\n+++ b/two.txt\n@@ -0,0 +1,2 @@\n+a\n+\n";
    let res2 = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": two_lines_patch, "check": false }));
    assert_eq!(res2["ok"], true, "res2: {res2}");
    assert_eq!(p.read_bytes("two.txt"), b"a\n\n");

    // 4c) New file with "\ No newline at end of file" must NOT get a trailing newline.
    let no_nl_new = "--- /dev/null\n+++ b/nonl.txt\n@@ -0,0 +1,1 @@\n+hello\n\\ No newline at end of file\n";
    let res3 = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": no_nl_new, "check": false }));
    assert_eq!(res3["ok"], true, "res3: {res3}");
    assert_eq!(p.read_bytes("nonl.txt"), b"hello", "new file with No newline marker must not end with LF");

    // 4d) Last hunk removing trailing newline on existing file.
    p.write("last.txt", b"first\nlast\n");
    let rm_nl = "--- a/last.txt\n+++ b/last.txt\n@@ -1,2 +1,2 @@\n first\n-last\n+last\n\\ No newline at end of file\n";
    let res4 = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": rm_nl, "check": false }));
    assert_eq!(res4["ok"], true, "res4: {res4}");
    assert_eq!(p.read_bytes("last.txt"), b"first\nlast", "last hunk must preserve No newline at end of file");

    // 4e) Last hunk adding trailing newline on existing file.
    let add_nl = "--- a/last.txt\n+++ b/last.txt\n@@ -1,2 +1,2 @@\n first\n-last\n\\ No newline at end of file\n+last\n";
    let res5 = p.run_bin("apply", &json!({ "root": p.root_str(), "patch": add_nl, "check": false }));
    assert_eq!(res5["ok"], true, "res5: {res5}");
    assert_eq!(p.read_bytes("last.txt"), b"first\nlast\n", "last hunk adding EOF newline must restore LF");
}

// Point 5: merge.rs memory bound for large blocks.
#[test]
fn p05_merge_bounds_memory_on_large_blocks() {
    let n = 1200usize;
    let file_owned: Vec<String> = (0..n).map(|i| format!("let line_{i} = {i};")).collect();
    let file_refs: Vec<&str> = file_owned.iter().map(String::as_str).collect();
    let mut search = file_owned.clone();
    search[600] = "let line_600 = 999999;".to_string(); // slip so it is NOT exact
    let mut replace = search.clone();
    replace[10] = "let line_10 = 42;".to_string();

    let err = edit::merge::merge(&file_refs, &search, &replace, |a, b| if a == b { 1.0 } else { 0.8 })
        .expect_err("large non-exact merge must refuse instead of allocating huge n*m DP tables");
    assert!(err.to_lowercase().contains("large") || err.to_lowercase().contains("exact"), "unexpected error: {err}");

    // Exact match beyond the DP limit should still work without guessing.
    let exact_search = file_owned.clone();
    let mut exact_replace = file_owned.clone();
    exact_replace[10] = "let line_10 = 42;".to_string();
    let ok = edit::merge::merge(&file_refs, &exact_search, &exact_replace, |a, b| if a == b { 1.0 } else { 0.0 })
        .expect("large exact match should succeed without DP");
    assert_eq!(ok[10], "let line_10 = 42;");
    assert_eq!(ok.len(), n);
}

// Point 6: undo dir 0700, files 0600, root check, and refuse when HOME is missing.
#[cfg(unix)]
#[test]
fn p06_undo_permissions_root_check_and_missing_home() {
    use std::os::unix::fs::PermissionsExt;

    let p = TempProj::new("p06");
    p.write("s.txt", b"secret = 1\n");

    // 6a) Refusal when HOME is unset.
    let bin = env!("CARGO_BIN_EXE_meridian-edit");
    let mut child = Command::new(bin).arg("apply").env_remove("HOME").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    child
        .stdin
        .as_mut()
        .unwrap()
        .write_all(
            json!({
                "root": p.root_str(),
                "edits": [{ "path": "s.txt", "search": "secret = 1", "replace": "secret = 2" }],
                "check": false
            })
            .to_string()
            .as_bytes(),
        )
        .unwrap();
    let out = child.wait_with_output().unwrap();
    let val: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(val["ok"], false, "apply must refuse when HOME is missing: {val}");
    assert_eq!(p.read("s.txt"), "secret = 1\n", "file must remain untouched when HOME is missing");

    // 6b) With HOME set, undo folder must be 0700 and undo file must be 0600.
    let res = p.run_bin(
        "apply",
        &json!({
            "root": p.root_str(),
            "edits": [{ "path": "s.txt", "search": "secret = 1", "replace": "secret = 2" }],
            "check": false
        }),
    );
    assert_eq!(res["ok"], true, "res: {res}");
    let undo_id = res["id"].as_str().unwrap();

    let undo_base = p.home.join(".meridian/cache/agent-coder/edit-undo");
    let mut found_file = None;
    for entry in fs::read_dir(&undo_base).unwrap() {
        let sub = entry.unwrap().path();
        if sub.is_dir() {
            let dir_mode = fs::metadata(&sub).unwrap().permissions().mode() & 0o777;
            assert_eq!(dir_mode, 0o700, "undo dir mode must be 0700, got {:o}", dir_mode);
            let candidate = sub.join(format!("{undo_id}.json"));
            if candidate.is_file() {
                let file_mode = fs::metadata(&candidate).unwrap().permissions().mode() & 0o777;
                assert_eq!(file_mode, 0o600, "undo file mode must be 0600, got {:o}", file_mode);
                found_file = Some(candidate);
            }
        }
    }
    let undo_file = found_file.expect("undo record file must exist");

    // 6c) Tampered root inside the undo record must be refused on restore.
    let mut rec: Value = serde_json::from_slice(&fs::read(&undo_file).unwrap()).unwrap();
    rec["root"] = json!("/some/other/root");
    fs::write(&undo_file, serde_json::to_vec(&rec).unwrap()).unwrap();

    let undo_res = p.run_bin("undo", &json!({ "root": p.root_str(), "id": undo_id }));
    assert_eq!(undo_res["ok"], false, "undo must refuse mismatched root: {undo_res}");
    assert_eq!(p.read("s.txt"), "secret = 2\n");
}

// Point 7: mismatched "..." count in search vs replace must be refused, never deleting skipped code.
#[test]
fn p07_ellipsis_mismatched_count_refused() {
    let p = TempProj::new("p07");
    let orig = "fn work() {\n    let a = 1;\n    keep_owner_code_1();\n    keep_owner_code_2();\n    let b = 2;\n}\n";
    p.write("lib.rs", orig.as_bytes());

    let res = p.run_bin(
        "apply",
        &json!({
            "root": p.root_str(),
            "edits": [{
                "path": "lib.rs",
                "search": "fn work() {\n    let a = 1;\n...\n    let b = 2;\n}",
                "replace": "fn work() {\n    let a = 10;\n    let b = 20;\n}"
            }]
        }),
    );
    assert_eq!(res["ok"], false, "mismatched ellipsis count must be refused: {res}");
    assert_eq!(p.read("lib.rs"), orig, "owner code must remain untouched after refusal");
}

// Point 8: collect_chains must bound exponential backtracking when anchors repeat.
#[test]
fn p08_collect_chains_bounded_time() {
    let p = TempProj::new("p08");
    let mut content = String::from("fn header() {}\n");
    for _ in 0..34 {
        content.push_str("}\n");
    }
    p.write("many.rs", content.as_bytes());

    // 8 "}" anchors separated by "...", then final anchor "fn header() {}" which only exists at line 1.
    let search = "}\n...\n}\n...\n}\n...\n}\n...\n}\n...\n}\n...\n}\n...\n}\n...\nfn header() {}";
    let replace = search;

    let t0 = Instant::now();
    let res = edit::matcher::apply_single_edit("many.rs", &content, search, replace);
    let elapsed = t0.elapsed();
    assert!(res.is_err(), "impossible chain must fail");
    assert!(elapsed.as_millis() < 150, "collect_chains took too long ({} ms); backtracking is unbounded", elapsed.as_millis());
}

// Point 9: CRLF, mixed EOL, no trailing EOL, and empty file preserve untouched lines byte-for-byte.
#[test]
fn p09_crlf_mixed_no_eof_and_empty_files() {
    // 9a) Pure CRLF via merged (blank step).
    let crlf = "a = 1\r\nb = 2\r\n\r\nc = 3\r\nd = 4\r\n";
    let r = edit::matcher::apply_single_edit("t.py", crlf, "b = 2\nc = 3", "b = 2\nc = 30").unwrap();
    assert_eq!(r.new_text, "a = 1\r\nb = 2\r\n\r\nc = 30\r\nd = 4\r\n");
    assert!(!r.new_text.contains("\r\r\n"));

    // 9b) Mixed line endings: untouched LF lines inside +-4 window of merged() must keep LF byte-for-byte.
    let mixed = "keep_lf_1 = 1\nkeep_lf_2 = 2\r\nkeep_lf_3 = 3\nmid_a = 10\r\n\r\nmid_b = 20\r\nkeep_lf_4 = 4\nkeep_crlf_5 = 5\r\n";
    let r2 = edit::matcher::apply_single_edit("mix.py", mixed, "mid_a = 10\nmid_b = 20", "mid_a = 10\nmid_b = 21").unwrap();
    assert_eq!(
        r2.new_text, "keep_lf_1 = 1\nkeep_lf_2 = 2\r\nkeep_lf_3 = 3\nmid_a = 10\r\n\r\nmid_b = 21\r\nkeep_lf_4 = 4\nkeep_crlf_5 = 5\r\n",
        "untouched lines in mixed-EOL file must stay byte-for-byte"
    );

    // 9c) File without trailing newline stays without trailing newline.
    let no_eof = "x = 1\ny = 2";
    let r3 = edit::matcher::apply_single_edit("n.py", no_eof, "y = 2", "y = 3").unwrap();
    assert_eq!(r3.new_text, "x = 1\ny = 3");

    // 9d) Empty file does not panic.
    let r4 = edit::matcher::apply_single_edit("e.py", "", "missing_line_12345", "replacement");
    assert!(r4.is_err());
}

// Point 10: diff when only last line end differs, and no-op edit writes no file or undo record.
#[test]
fn p10_diff_eof_newline_and_noop_writes_nothing() {
    let d1 = edit::diff::unified_diff("a.txt", "hello\n", "hello");
    assert!(!d1.is_empty(), "diff must not be empty when trailing newline is removed");
    assert!(d1.contains("No newline at end of file"), "diff should mention No newline at end of file: {d1}");

    let d2 = edit::diff::unified_diff("a.txt", "hello", "hello\n");
    assert!(!d2.is_empty(), "diff must not be empty when trailing newline is added");
    assert!(d2.contains("No newline at end of file"), "diff should mention No newline at end of file: {d2}");

    let p = TempProj::new("p10");
    p.write("same.txt", b"hello\n");
    let res = p.run_bin(
        "apply",
        &json!({
            "root": p.root_str(),
            "edits": [{ "path": "same.txt", "search": "hello", "replace": "hello" }],
            "check": false
        }),
    );
    assert_eq!(res["ok"], true, "res: {res}");
    assert!(res["id"].is_null(), "no-op edit must not create an undo record: {res}");
    assert!(!p.home.join(".meridian/cache/agent-coder/edit-undo").exists(), "no-op edit must not create undo directory/file");
}

// Point 11: stdin limit and similar-match line removal reported in result.
#[test]
fn p11_stdin_limit_and_similar_removal_reported() {
    // 11a) Stdin over 16 MB must be rejected with a limit message (not unbounded read).
    let bin = env!("CARGO_BIN_EXE_meridian-edit");
    let mut child = Command::new(bin).arg("apply").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    {
        let mut stdin = child.stdin.take().unwrap();
        let chunk = vec![b' '; 1024 * 1024];
        for _ in 0..17 {
            if stdin.write_all(&chunk).is_err() {
                break;
            }
        }
    }
    let out = child.wait_with_output().unwrap();
    assert!(out.status.success());
    let val: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(val["ok"], false, "val: {val}");
    let why = val["why"].as_str().unwrap_or("").to_lowercase();
    assert!(why.contains("limit") || why.contains("large") || why.contains("mb"), "expected stdin size limit error, got: {val}");

    // 11b) Removing a line matched only by similarity must be reported in the result.
    let p = TempProj::new("p11");
    p.write("cfg.py", b"first_setting = 100\nold_timeout_ms = 5000\nthird_setting = 300\n");
    let res = p.run_bin(
        "apply",
        &json!({
            "root": p.root_str(),
            "edits": [{
                "path": "cfg.py",
                "search": "first_setting = 100\nold_timeout_ms = 5700\nthird_setting = 300",
                "replace": "first_setting = 100\nthird_setting = 300"
            }],
            "check": false
        }),
    );
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(p.read("cfg.py"), "first_setting = 100\nthird_setting = 300\n");
    let notes = res["files"][0]["notes"].as_array().expect("result must report similar-match removal in notes");
    assert!(!notes.is_empty(), "notes must not be empty: {res}");
    let joined = notes.iter().filter_map(|v| v.as_str()).collect::<Vec<_>>().join(" ");
    assert!(joined.contains("5000") && joined.contains("5700"), "notes should name both file and search line: {joined}");
}

// Point 12: own look at check.rs — C++ raw string with multi-byte UTF-8 and shell arithmetic bit shift.
#[test]
fn p12_check_cpp_raw_string_utf8_and_shell_bitshift() {
    let cpp = "const char* msg = R\"(čćžšđ — utf8 inside raw string)\";\nint main() { return 0; }\n";
    let res = edit::check::check_source(Path::new("demo.cpp"), cpp);
    assert!(res.whole, "C++ raw string with UTF-8 must be whole: {:?}", res.issues);

    let sh = "#!/bin/sh\nx=$(( 1 << 2 ))\necho \"$x\"\n";
    let res_sh = edit::check::check_source(Path::new("demo.sh"), sh);
    assert!(res_sh.whole, "shell arithmetic << must not be treated as heredoc: {:?}", res_sh.issues);
}

/// Lines added at the very end or the very top by a block that is only similar: on their own lines, and nothing breaks off.
#[test]
fn p13_lines_added_at_the_edges_of_a_file() {
    let search = "first_setting = 100\nsecond_setting = 2000\nthird_setting = 30000"; // the blank line of the file is left out
    for end in ["\n", "", "\r\n"] {
        let eol = if end == "\r\n" { "\r\n" } else { "\n" };
        let file = format!("first_setting = 100{eol}second_setting = 2000{eol}{eol}third_setting = 30000{end}");
        let after = edit::matcher::apply_single_edit("a.py", &file, search, &format!("{search}\nfourth = 4")).unwrap();
        assert_eq!(after.new_text, format!("first_setting = 100{eol}second_setting = 2000{eol}{eol}third_setting = 30000{eol}fourth = 4{end}"));
        let top = edit::matcher::apply_single_edit("a.py", &file, search, &format!("zero = 0\n{search}")).unwrap();
        assert_eq!(top.new_text, format!("zero = 0{eol}{file}"));
    }
}

/// The last change of a hunk may look like a file header when another hunk follows; the counts say what it is.
#[test]
fn p14_a_change_that_looks_like_a_header_at_the_end_of_a_hunk() {
    let patch = "--- a/q.sql\n+++ b/q.sql\n@@ -1,2 +1,2 @@\n one\n--- old\n+++ new\n@@ -9,1 +9,1 @@\n-x\n+y\n";
    let p = edit::patch::parse_unified_diff(patch).unwrap();
    assert_eq!(p.len(), 2);
    assert_eq!((p[0].search.as_str(), p[0].replace.as_str(), p[1].path.as_str()), ("one\n-- old", "one\n++ new", "q.sql"));
}

#[test]
fn p15_paths_as_diff_and_git_write_them() {
    let one = |old: &str, new: &str| edit::patch::parse_unified_diff(&format!("--- {old}\n+++ {new}\n@@ -1,1 +1,1 @@\n-x\n+y\n")).unwrap()[0].path.clone();
    assert_eq!(one("a/src/m.py", "b/src/m.py"), "src/m.py");
    assert_eq!(one("b/m.py", "b/m.py"), "b/m.py", "a folder that is called b is no prefix");
    assert_eq!(one("\"a/\\304\\215aj.txt\"", "\"b/\\304\\215aj.txt\""), "čaj.txt", "git writes other letters as octal");
}

/// A heredoc inside two subshells is still one; only (( ... )) is arithmetic.
#[test]
fn p16_heredoc_in_nested_subshells() {
    let sh = "( (cat <<EOF\nit's fine\nEOF\n) )\n";
    let r = edit::check::check_source(Path::new("a.sh"), sh);
    assert!(r.whole, "{:?}", r.issues);
}

/// Out of steps with one place found: there may be another, so nothing is chosen.
#[test]
fn p17_a_place_found_before_the_steps_ran_out_is_not_the_only_one() {
    let mut file = String::from("start_here();\n");
    for i in 0..60 {
        file.push_str("}\n");
        file.push_str(&format!("line_{i}();\n"));
    }
    file.push_str("the_end();\n");
    let search = "start_here();\n...\n}\n...\n}\n...\n}\n...\nthe_end();";
    let e = edit::matcher::apply_single_edit("m.rs", &file, search, search).unwrap_err();
    assert!(e.why.contains('\''), "{}", e.why);
}
