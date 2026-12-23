use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::{json, Value};

static COUNTER: AtomicU64 = AtomicU64::new(1);

fn check_one(ext: &str, src: &str) -> Value {
    let id = COUNTER.fetch_add(1, Ordering::Relaxed);
    let dir: PathBuf = std::env::temp_dir().join(format!(
        "meridian-edit-reg-{}-{}",
        std::process::id(),
        id
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let name = format!("sample.{ext}");
    fs::write(dir.join(&name), src).unwrap();

    let res = edit::run(
        "check",
        &json!({
            "root": dir.to_string_lossy(),
            "files": [name]
        }),
    );
    let _ = fs::remove_dir_all(&dir);
    res
}

#[test]
fn shell_case_inside_function_braces() {
    let src = r#"#!/bin/sh
okname() {
    case "$1" in
        ''|.*|*/*|*[!A-Za-z0-9._-]*) return 1 ;;
        *.gguf|*.litertlm) return 0 ;;
        *) return 1 ;;
    esac
}
"#;
    let res = check_one("sh", src);
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["whole"], true, "false alarm: {res}");
}

#[test]
fn shell_case_inside_subshell_parens() {
    let src = r#"#!/bin/sh
check_docs () (
    for v in a b; do
        case "$v" in
            git-merge-*) continue ;;
            a | b) echo "$v" ;;
        esac
    done
    exit 0
)
"#;
    let res = check_one("sh", src);
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["whole"], true, "false alarm: {res}");
}

#[test]
fn rust_multiline_double_quoted_and_c_raw_strings() {
    let src = r##"fn demo() {
    let header = format!("{} ({} lines)
second line", "file.rs", 10);
    let cstr = cr#"hello ("world")"#;
    println!("{header} {cstr:?}");
}
"##;
    let res = check_one("rs", src);
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["whole"], true, "false alarm: {res}");
}

#[test]
fn kotlin_multiline_string_interpolation() {
    let src = r#"fun validate(input: String, start: Int, end: Int) {
    require(start < end) {
        "Invalid URL port: \"${input.substring(
            start,
            end,
        )}\""
    }
}
"#;
    let res = check_one("kt", src);
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["whole"], true, "false alarm: {res}");
}

#[test]
fn kotlin_triple_quoted_trailing_quotes() {
    let src = r#"fun checkHost(host: String) {
    assertInvalid("http://$host/", """Invalid URL host: "$host"""")
}
"#;
    let res = check_one("kt", src);
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["whole"], true, "false alarm: {res}");
}

#[test]
fn kotlin_multi_dollar_string_interpolation() {
    let src = r#"val header = $$"Fragment-Host: pkg; bundle-version=\"${range;[==,+);$${project.version}}\""
"#;
    let res = check_one("kt", src);
    assert_eq!(res["ok"], true, "res: {res}");
    assert_eq!(res["files"][0]["whole"], true, "false alarm: {res}");
}
