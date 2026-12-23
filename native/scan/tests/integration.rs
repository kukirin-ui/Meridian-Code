use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::{json, Value};

static COUNTER: AtomicU64 = AtomicU64::new(1);

struct TempDir {
    path: PathBuf,
}

impl TempDir {
    fn new(label: &str) -> Self {
        let id = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "meridian-scan-test-{}-{}-{}",
            label,
            std::process::id(),
            id
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp dir");
        Self { path: dir }
    }

    fn write(&self, rel: &str, content: &str) {
        let full = self.path.join(rel);
        if let Some(p) = full.parent() {
            fs::create_dir_all(p).expect("mkdir");
        }
        fs::write(&full, content).expect("write file");
    }

    fn write_bytes(&self, rel: &str, bytes: &[u8]) {
        let full = self.path.join(rel);
        if let Some(p) = full.parent() {
            fs::create_dir_all(p).expect("mkdir");
        }
        fs::write(&full, bytes).expect("write bytes");
    }

    fn root_str(&self) -> String {
        self.path.to_string_lossy().into_owned()
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        if let Ok(canon) = fs::canonicalize(&self.path) {
            let _ = fs::remove_file(scan::cache::cache_path_for(&canon));
        }
        let _ = fs::remove_dir_all(&self.path);
    }
}

fn clear_cache(dir: &Path) {
    if let Ok(canon) = fs::canonicalize(dir) {
        let _ = fs::remove_file(scan::cache::cache_path_for(&canon));
    }
}

#[test]
fn all_twelve_languages_and_no_string_or_comment_leaks() {
    let tmp = TempDir::new("langs");

    tmp.write(
        "app.py",
        r#"# def ghost_py_comment(): pass
import helper_mod
MAX_RETRIES = 3
def compute_score(x):
    s = "def ghost_py_string(): return ghost_use"
    return x + MAX_RETRIES
class ScoreRunner:
    pass
"#,
    );
    tmp.write(
        "web.js",
        r#"// function ghost_js_comment() {}
import { renderView } from "./ui.ts";
export function startApp() {
  const txt = "function ghost_js_string() {}";
  return renderView(txt);
}
const obj = {
  maybeMethod: function() { return 1; }
};
"#,
    );
    tmp.write(
        "ui.ts",
        r#"/* interface GhostTsComment {} */
export interface ViewProps { title: string; }
export const renderView = (p: ViewProps): string => {
  return p.title;
};
"#,
    );
    tmp.write(
        "Main.java",
        r#"import com.demo.Util;
public class MainApp {
    public void launchApp() {
        String s = "class GhostJava {}";
    }
}
"#,
    );
    tmp.write(
        "Engine.kt",
        r#"/* outer /* fun ghostKotlinNested() {} */ still comment */
import com.demo.MainApp
class KotlinEngine {
    fun runEngine() {
        val msg = "fun ghostKotlinStr() {}"
    }
}
"#,
    );
    tmp.write(
        "core.c",
        r#"#include "core.h"
int proto_only(int x);
int add_numbers(int a, int b) {
    /* int ghost_c_fn() { return 0; } */
    return a + b;
}
"#,
    );
    tmp.write(
        "vec.cpp",
        r#"#include "core.h"
namespace math {
struct Vec2 { float x; float y; };
float dot_product(Vec2 a, Vec2 b) {
    const char* s = R"raw(struct GhostCpp {};)raw";
    return a.x * b.x + a.y * b.y;
}
}
"#,
    );
    tmp.write(
        "lib.rs",
        r##"/* outer /* fn ghost_rust_nested() {} */ */
use std::io;
pub struct ScannerConfig { pub threads: usize }
pub fn run_scanner() -> usize {
    let s = r#"fn ghost_rust_raw() {}"#;
    s.len()
}
"##,
    );
    tmp.write(
        "srv.go",
        r#"package main
import "fmt"
type Server struct{}
func (s *Server) HandleReq() {
    _ = `func ghostGoRaw() {}`
    fmt.Println("ok")
}
"#,
    );
    tmp.write(
        "deploy.sh",
        r#"#!/bin/bash
# function ghost_sh() { echo no; }
source ./env.sh
function deploy_release() {
    echo "function ghost_sh_str() {}"
}
"#,
    );
    tmp.write(
        "mod.lua",
        r#"--[[
function ghost_lua_block() end
]]
local M = require("core")
function M.init_lua()
    return "function ghost_lua_str() end"
end
helper_lua = function() return 1 end
"#,
    );
    tmp.write(
        "worker.rb",
        r#"=begin
def ghost_ruby_block
end
=end
require "json"
class RubyWorker
  attr_accessor :job_name
  def perform_job
    "def ghost_ruby_str; end"
  end
end
"#,
    );

    clear_cache(&tmp.path);
    let idx = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(idx["ok"], true, "index failed: {idx}");
    assert_eq!(idx["code_files"], 12);
    assert!(idx["definitions"].as_u64().unwrap() >= 18);

    // Ensure no ghost definitions or uses from comments/strings leaked
    for ghost in [
        "ghost_py_comment",
        "ghost_py_string",
        "ghost_use",
        "ghost_js_comment",
        "ghost_js_string",
        "GhostTsComment",
        "GhostJava",
        "ghostKotlinNested",
        "ghostKotlinStr",
        "ghost_c_fn",
        "GhostCpp",
        "ghost_rust_nested",
        "ghost_rust_raw",
        "ghostGoRaw",
        "ghost_sh",
        "ghost_sh_str",
        "ghost_lua_block",
        "ghost_lua_str",
        "ghost_ruby_block",
        "ghost_ruby_str",
    ] {
        let u = scan::run("uses", &json!({ "root": tmp.root_str(), "name": ghost }));
        assert_eq!(u["ok"], true);
        assert_eq!(u["definitions"].as_array().unwrap().len(), 0, "leaked def: {ghost}");
        assert_eq!(u["uses"].as_array().unwrap().len(), 0, "leaked use: {ghost}");
    }

    // Verify uncertain definitions are marked sure: false
    for unsure_name in ["proto_only", "maybeMethod", "MAX_RETRIES", "helper_lua", "job_name"] {
        let u = scan::run("uses", &json!({ "root": tmp.root_str(), "name": unsure_name }));
        let defs = u["definitions"].as_array().unwrap();
        assert!(!defs.is_empty(), "expected definition for {unsure_name}");
        assert_eq!(defs[0]["sure"], false, "expected sure:false for {unsure_name}");
    }

    // Verify confident definitions are marked sure: true
    for sure_name in ["compute_score", "startApp", "renderView", "run_scanner", "HandleReq", "perform_job"] {
        let u = scan::run("uses", &json!({ "root": tmp.root_str(), "name": sure_name }));
        let defs = u["definitions"].as_array().unwrap();
        assert!(!defs.is_empty(), "expected definition for {sure_name}");
        assert_eq!(defs[0]["sure"], true, "expected sure:true for {sure_name}");
    }
}

#[test]
fn map_find_search_uses_impact() {
    let tmp = TempDir::new("ops");
    tmp.write(
        "src/parser.js",
        r#"export function parseTokenStream(input) {
  return input.split(" ");
}
export function helperUnused() { return 0; }
"#,
    );
    tmp.write(
        "src/engine.js",
        r#"import { parseTokenStream } from "./parser.js";
export function runQueryEngine(q) {
  return parseTokenStream(q);
}
"#,
    );
    tmp.write(
        "src/cli.js",
        r#"import { runQueryEngine } from "./engine.js";
export function mainEntry() {
  return runQueryEngine("hello");
}
"#,
    );
    tmp.write(
        "tests/engine.test.js",
        r#"import { runQueryEngine } from "../src/engine.js";
function testEngine() {
  return runQueryEngine("test");
}
"#,
    );

    clear_cache(&tmp.path);

    // 1. map with focus
    let m = scan::run(
        "map",
        &json!({ "root": tmp.root_str(), "focus": "src/parser.js", "budget": 4000 }),
    );
    assert_eq!(m["ok"], true);
    let map_str = m["map"].as_str().unwrap();
    assert!(map_str.starts_with("src/parser.js"), "expected focused file first:\n{map_str}");
    assert!(map_str.contains("parseTokenStream"));

    // 2. find with camelCase & snake_case splitting
    let f = scan::run(
        "find",
        &json!({ "root": tmp.root_str(), "words": "token_stream", "k": 5 }),
    );
    assert_eq!(f["ok"], true);
    let results = f["results"].as_array().unwrap();
    assert!(!results.is_empty());
    assert_eq!(results[0]["name"], "parseTokenStream");
    assert!(results[0]["score"].as_f64().unwrap() > 0.0);
    assert!(!results[0]["reason"].as_str().unwrap().is_empty());

    // 3. search literal & regex with 1-line context
    let s1 = scan::run(
        "search",
        &json!({ "root": tmp.root_str(), "pattern": "runQueryEngine", "regex": false, "max": 10 }),
    );
    assert_eq!(s1["ok"], true);
    let matches = s1["matches"].as_array().unwrap();
    assert!(matches.len() >= 3);
    assert!(matches.iter().any(|m| m["before"].is_string() || m["after"].is_string()));

    let s2 = scan::run(
        "search",
        &json!({ "root": tmp.root_str(), "pattern": "^export\\s+function\\s+[a-z]+Query", "regex": true, "path": "src" }),
    );
    assert_eq!(s2["ok"], true);
    let m2 = s2["matches"].as_array().unwrap();
    assert_eq!(m2.len(), 1);
    assert_eq!(m2[0]["file"], "src/engine.js");
    assert_eq!(m2[0]["line"], 2);

    // 4. uses
    let u = scan::run("uses", &json!({ "root": tmp.root_str(), "name": "parseTokenStream" }));
    assert_eq!(u["ok"], true);
    assert_eq!(u["definitions"].as_array().unwrap().len(), 1);
    assert_eq!(u["definitions"][0]["file"], "src/parser.js");
    let uses = u["uses"].as_array().unwrap();
    assert!(uses.iter().any(|x| x["file"] == "src/engine.js"));

    // 5. impact (direct + transitive + tests)
    let imp = scan::run(
        "impact",
        &json!({ "root": tmp.root_str(), "files": ["src/parser.js"] }),
    );
    assert_eq!(imp["ok"], true);
    let direct = imp["direct"].as_array().unwrap();
    let trans = imp["transitive"].as_array().unwrap();
    let tests = imp["tests"].as_array().unwrap();
    assert!(direct.iter().any(|x| x["file"] == "src/engine.js"), "direct: {imp}");
    assert!(trans.iter().any(|x| x["file"] == "src/cli.js"), "transitive: {imp}");
    assert!(tests.iter().any(|x| x["file"] == "tests/engine.test.js"), "tests: {imp}");
}

#[test]
fn incremental_refresh_and_corrupt_cache_recovery() {
    let tmp = TempDir::new("cache");
    tmp.write("a.py", "def alpha():\n    return 1\n");
    tmp.write("b.py", "def beta():\n    return 2\n");
    clear_cache(&tmp.path);

    let r1 = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(r1["ok"], true);
    assert_eq!(r1["refreshed"], 2);
    assert_eq!(r1["rebuilt"], true);

    // Second run: nothing changed -> 0 refreshed, 2 cached
    let r2 = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(r2["ok"], true);
    assert_eq!(r2["refreshed"], 0);
    assert_eq!(r2["cached"], 2);
    assert_eq!(r2["rebuilt"], false);

    // Modify one file -> only 1 refreshed
    tmp.write("b.py", "def beta():\n    return 222\ndef gamma():\n    return 3\n");
    let r3 = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(r3["ok"], true);
    assert_eq!(r3["refreshed"], 1);
    assert_eq!(r3["cached"], 1);
    assert_eq!(r3["definitions"], 3);

    // Corrupt the cache file -> automatically rebuilt, never trusted or panicked
    let canon = fs::canonicalize(&tmp.path).unwrap();
    let cpath = scan::cache::cache_path_for(&canon);
    fs::write(&cpath, b"{corrupt truncated json!!!").unwrap();

    let r4 = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(r4["ok"], true);
    assert_eq!(r4["rebuilt"], true);
    assert_eq!(r4["files"], 2);
    assert_eq!(r4["definitions"], 3);
}

#[test]
fn skips_binary_oversized_gitignore_skip_dirs_and_symlink_escapes() {
    let tmp = TempDir::new("filters");
    let outside = TempDir::new("outside");
    outside.write("secret.py", "def secret_outside(): pass\n");

    tmp.write(".gitignore", "*.log\nignored_dir/\n!keep.log\n");
    tmp.write("good.py", "def good_fn(): pass\n");
    tmp.write("drop.log", "should be ignored\n");
    tmp.write("keep.log", "negated gitignore kept\n");
    tmp.write("ignored_dir/skip.py", "def ignored_fn(): pass\n");
    tmp.write("node_modules/pkg/index.js", "function skipped_nm() {}\n");
    tmp.write("target/debug/out.rs", "fn skipped_target() {}\n");
    tmp.write_bytes("blob.bin", &[0x7f, b'E', b'L', b'F', 0, 1, 2, 3]);

    // > 4 MB text file
    let big = vec![b'a'; 4 * 1024 * 1024 + 128];
    tmp.write_bytes("huge.txt", &big);

    // Symlink escaping root
    #[cfg(unix)]
    {
        let link_path = tmp.path.join("escape.py");
        std::os::unix::fs::symlink(outside.path.join("secret.py"), &link_path).unwrap();
    }

    clear_cache(&tmp.path);
    let idx = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(idx["ok"], true, "index: {idx}");

    // Skipped list must report both blob.bin and huge.txt
    let skipped = idx["skipped"].as_array().unwrap();
    assert!(
        skipped.iter().any(|s| s["path"] == "blob.bin" && s["why"].as_str().unwrap().contains("binary")),
        "expected blob.bin in skipped: {skipped:?}"
    );
    assert!(
        skipped.iter().any(|s| s["path"] == "huge.txt" && s["why"].as_str().unwrap().contains("4 MB")),
        "expected huge.txt in skipped: {skipped:?}"
    );

    // Verify skipped dirs, gitignored files, and escaped symlink are NOT indexed
    for absent in ["secret_outside", "ignored_fn", "skipped_nm", "skipped_target"] {
        let u = scan::run("uses", &json!({ "root": tmp.root_str(), "name": absent }));
        assert_eq!(u["definitions"].as_array().unwrap().len(), 0, "{absent} should not be indexed");
    }

    // Verify keep.log (negated gitignore) IS searchable, drop.log is NOT
    let s = scan::run("search", &json!({ "root": tmp.root_str(), "pattern": "negated gitignore" }));
    assert_eq!(s["matches"].as_array().unwrap().len(), 1);
    let s_drop = scan::run("search", &json!({ "root": tmp.root_str(), "pattern": "should be ignored" }));
    assert_eq!(s_drop["matches"].as_array().unwrap().len(), 0);

    // Path traversal rejection
    let esc = scan::run(
        "search",
        &json!({ "root": tmp.root_str(), "pattern": "x", "path": "../outside" }),
    );
    assert_eq!(esc["ok"], false);
    assert!(esc["why"].as_str().unwrap().contains("outside"));

    #[cfg(unix)]
    {
        let sym_esc = scan::run(
            "impact",
            &json!({ "root": tmp.root_str(), "files": ["escape.py"] }),
        );
        assert_eq!(sym_esc["ok"], false);
        assert!(sym_esc["why"].as_str().unwrap().contains("outside"));
    }
}

#[test]
fn cli_never_panics_on_bad_input() {
    let bin = env!("CARGO_BIN_EXE_meridian-scan");

    // Bad JSON
    let mut child = Command::new(bin)
        .arg("index")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("spawn meridian-scan");
    child.stdin.as_mut().unwrap().write_all(b"{not json").unwrap();
    let out = child.wait_with_output().unwrap();
    assert!(out.status.success());
    let v: Value = serde_json::from_slice(&out.stdout).expect("valid json output");
    assert_eq!(v["ok"], false);

    // Unknown op
    let mut child2 = Command::new(bin)
        .arg("bogus_op")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("spawn meridian-scan");
    child2.stdin.as_mut().unwrap().write_all(b"{}").unwrap();
    let out2 = child2.wait_with_output().unwrap();
    assert!(out2.status.success());
    let v2: Value = serde_json::from_slice(&out2.stdout).expect("valid json output");
    assert_eq!(v2["ok"], false);
    assert!(v2["why"].as_str().unwrap().contains("unknown operation"));
}

#[test]
fn binary_cache_version_checksum_and_truncation_recovery() {
    let tmp = TempDir::new("bincache");
    tmp.write("mod.rs", "pub fn calc_value(x: i32) -> i32 { x + 1 }\n");
    clear_cache(&tmp.path);

    let r1 = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(r1["ok"], true);
    assert_eq!(r1["rebuilt"], true);

    let canon = fs::canonicalize(&tmp.path).unwrap();
    let cpath = scan::cache::cache_path_for(&canon);
    let raw = fs::read(&cpath).unwrap();
    assert_eq!(&raw[0..4], scan::cache::CACHE_MAGIC);
    assert_eq!(raw[4], scan::cache::INDEX_VERSION);

    // 1. Old/wrong version byte -> rebuilds cleanly
    let mut bad_ver = raw.clone();
    bad_ver[4] = 99;
    fs::write(&cpath, &bad_ver).unwrap();
    let rv = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(rv["ok"], true);
    assert_eq!(rv["rebuilt"], true);

    // 2. Single bit flip in payload -> CRC mismatch -> rebuilds cleanly
    let raw2 = fs::read(&cpath).unwrap();
    let mut bad_crc = raw2.clone();
    let last = bad_crc.len() - 1;
    bad_crc[last] ^= 0x01;
    fs::write(&cpath, &bad_crc).unwrap();
    let rc = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(rc["ok"], true);
    assert_eq!(rc["rebuilt"], true);

    // 3. Truncated buffer -> bounds-checked -> rebuilds cleanly
    let raw3 = fs::read(&cpath).unwrap();
    fs::write(&cpath, &raw3[..raw3.len() / 2]).unwrap();
    let rt = scan::run("index", &json!({ "root": tmp.root_str() }));
    assert_eq!(rt["ok"], true);
    assert_eq!(rt["rebuilt"], true);
    assert_eq!(rt["files"], 1);
}

#[test]
fn ranking_without_noise_rarity_locality_and_test_demotion() {
    let tmp = TempDir::new("ranking");

    // 6 files all define noisy generic helper `get` and `add`
    for i in 0..6 {
        tmp.write(
            &format!("noise/n{i}.js"),
            "export function get() { return 1; }\nexport function add(a, b) { return a + b; }\n",
        );
    }

    // Production file defining rare domain symbol `dispatchPayment` plus noisy `get`
    tmp.write(
        "app/billing.js",
        "export function get() { return 0; }\nexport function dispatchPayment(order) { return order; }\n",
    );
    // Caller importing billing.js and calling dispatchPayment + get
    tmp.write(
        "app/checkout.js",
        "import { dispatchPayment, get } from \"./billing.js\";\nexport function finishOrder(o) { get(); return dispatchPayment(o); }\n",
    );
    // Same-folder helper also calling dispatchPayment
    tmp.write(
        "app/refund.js",
        "export function refundOrder(o) { return dispatchPayment(o); }\n",
    );
    // Test and mock files that reference billing.js heavily
    tmp.write(
        "tests/billing.test.js",
        "import { dispatchPayment } from \"../app/billing.js\";\nexport function testBilling() { return dispatchPayment(1); }\n",
    );
    tmp.write(
        "mocks/billing_mock.js",
        "export function dispatchPaymentMock() { return 0; }\n",
    );

    clear_cache(&tmp.path);

    // 1. Focus on app/billing.js: rare `dispatchPayment` must appear before noisy `get`
    let m = scan::run(
        "map",
        &json!({ "root": tmp.root_str(), "focus": "app/billing.js", "budget": 6000 }),
    );
    assert_eq!(m["ok"], true);
    let files = m["files"].as_array().unwrap();
    assert_eq!(files[0]["path"], "app/billing.js");
    let defs = files[0]["defs"].as_array().unwrap();
    assert_eq!(defs[0]["name"], "dispatchPayment", "rare domain def should beat noisy 'get': {defs:?}");

    // 2. Without test focus, production files rank above test/mock files
    let m_prod = scan::run("map", &json!({ "root": tmp.root_str(), "budget": 6000 }));
    let prod_paths: Vec<&str> = m_prod["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x["path"].as_str().unwrap())
        .collect();
    let billing_pos = prod_paths.iter().position(|&p| p == "app/billing.js").unwrap();
    let test_pos = prod_paths.iter().position(|&p| p == "tests/billing.test.js").unwrap();
    assert!(billing_pos < test_pos, "prod should rank above test: {prod_paths:?}");

    // 3. When focus IS a test file, that test file ranks #1
    let m_test = scan::run(
        "map",
        &json!({ "root": tmp.root_str(), "focus": "tests/billing.test.js", "budget": 6000 }),
    );
    let test_files = m_test["files"].as_array().unwrap();
    assert_eq!(test_files[0]["path"], "tests/billing.test.js");
}

#[test]
fn js_template_interpolations_are_uses_and_shell_heredocs_stay_text() {
    let tmp = TempDir::new("tpl_heredoc");

    tmp.write(
        "src/fmt.js",
        "export function formatUser(x) { return x; }\nexport function deepHelper(y) { return y; }\n",
    );
    tmp.write(
        "src/view.ts",
        r#"import { formatUser, deepHelper } from "./fmt.js";
export function renderBanner(userName: string) {
  return `function ghostTplDef() {} hello ${formatUser({ id: `inner ${deepHelper(userName)}` })} tail ghostTplText`;
}
"#,
    );
    tmp.write(
        "scripts/run.sh",
        r#"#!/bin/bash
cat <<'EOF'
function ghost_heredoc_fn() {
  echo ghost_heredoc_ident
}
EOF
cat <<-INDENT
	function ghost_indented_heredoc() {
	  echo ghost_indented_ident
	}
	INDENT
function real_after_heredoc() {
  echo ok
}
"#,
    );

    clear_cache(&tmp.path);

    // JS/TS template interpolation names ARE counted as uses
    let u1 = scan::run("uses", &json!({ "root": tmp.root_str(), "name": "formatUser" }));
    assert_eq!(u1["ok"], true);
    assert!(
        u1["uses"].as_array().unwrap().iter().any(|x| x["file"] == "src/view.ts"),
        "expected formatUser inside template ${{...}} to be a use: {u1}"
    );
    let u2 = scan::run("uses", &json!({ "root": tmp.root_str(), "name": "deepHelper" }));
    assert!(
        u2["uses"].as_array().unwrap().iter().any(|x| x["file"] == "src/view.ts"),
        "expected nested template deepHelper to be a use: {u2}"
    );

    // Text outside ${...} in JS/TS template is NOT a def or use
    for ghost in ["ghostTplDef", "ghostTplText"] {
        let ug = scan::run("uses", &json!({ "root": tmp.root_str(), "name": ghost }));
        assert_eq!(ug["definitions"].as_array().unwrap().len(), 0, "leaked def: {ghost}");
        assert_eq!(ug["uses"].as_array().unwrap().len(), 0, "leaked use: {ghost}");
    }

    // Shell heredoc content is NEVER a def or use
    for ghost in [
        "ghost_heredoc_fn",
        "ghost_heredoc_ident",
        "ghost_indented_heredoc",
        "ghost_indented_ident",
    ] {
        let ug = scan::run("uses", &json!({ "root": tmp.root_str(), "name": ghost }));
        assert_eq!(ug["definitions"].as_array().unwrap().len(), 0, "heredoc leaked def: {ghost}");
        assert_eq!(ug["uses"].as_array().unwrap().len(), 0, "heredoc leaked use: {ghost}");
    }

    // Function after shell heredoc IS parsed normally
    let real = scan::run("uses", &json!({ "root": tmp.root_str(), "name": "real_after_heredoc" }));
    assert_eq!(real["definitions"].as_array().unwrap().len(), 1);
}

#[test]
fn around_returns_whole_functions_callers_callees_and_respects_budget() {
    let tmp = TempDir::new("around");
    tmp.write(
        "src/math.js",
        r#"export function clampValue(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}
"#,
    );
    tmp.write(
        "src/calc.js",
        r#"import { clampValue } from "./math.js";
export function computeRatio(a, b) {
  const raw = a / b;
  const safe = clampValue(raw, 0, 1);
  return safe * 100;
}
"#,
    );
    tmp.write(
        "src/entry.js",
        r#"import { computeRatio } from "./calc.js";
export function renderMetric(x, y) {
  const pct = computeRatio(x, y);
  return pct;
}
"#,
    );

    clear_cache(&tmp.path);

    // Line 4 of src/calc.js is inside computeRatio -> must return whole computeRatio, caller renderMetric, callee clampValue
    let res = scan::run(
        "around",
        &json!({
            "root": tmp.root_str(),
            "places": [{ "path": "src/calc.js", "line": 4 }],
            "budget": 4000
        }),
    );
    assert_eq!(res["ok"], true, "around failed: {res}");
    let items = res["items"].as_array().unwrap();
    assert!(items.len() >= 3, "expected target + caller + callee: {res}");
    assert_eq!(items[0]["role"], "target");
    assert_eq!(items[0]["name"], "computeRatio");
    assert_eq!(items[0]["start_line"], 2);
    assert_eq!(items[0]["end_line"], 6);
    assert!(items[0]["code"].as_str().unwrap().trim_end().ends_with('}'));

    assert!(items.iter().any(|x| x["role"] == "caller" && x["name"] == "renderMetric"), "missing caller: {res}");
    assert!(items.iter().any(|x| x["role"] == "callee" && x["name"] == "clampValue"), "missing callee: {res}");

    // Tight budget: must cut at whole-function boundaries, never mid-function
    let tight = scan::run(
        "around",
        &json!({
            "root": tmp.root_str(),
            "places": [{ "path": "src/calc.js", "line": 4 }],
            "budget": 180
        }),
    );
    assert_eq!(tight["ok"], true);
    assert_eq!(tight["truncated"], true);
    assert!(tight["chars"].as_u64().unwrap() <= 180);
    for it in tight["items"].as_array().unwrap() {
        assert!(it["code"].as_str().unwrap().trim_end().ends_with('}'), "cut mid-function: {it}");
    }
}

#[test]
fn edges_file_and_folder_levels_with_focus_and_max() {
    let tmp = TempDir::new("edges");
    tmp.write("core/net.js", "export function sendPacket(p) { return p; }\n");
    tmp.write("ui/panel.js", "import { sendPacket } from \"../core/net.js\";\nexport function showPanel() { return sendPacket(1); }\n");
    tmp.write("app/main.js", "import { showPanel } from \"../ui/panel.js\";\nexport function bootApp() { return showPanel(); }\n");

    clear_cache(&tmp.path);

    // File level
    let ef = scan::run("edges", &json!({ "root": tmp.root_str(), "level": "file" }));
    assert_eq!(ef["ok"], true, "edges file: {ef}");
    assert_eq!(ef["level"], "file");
    let edges = ef["edges"].as_array().unwrap();
    assert!(edges.iter().any(|e| e["from"] == "ui/panel.js" && e["to"] == "core/net.js"));
    assert!(edges.iter().any(|e| e["from"] == "app/main.js" && e["to"] == "ui/panel.js"));

    // Folder level with focus and max=1
    let ed = scan::run(
        "edges",
        &json!({ "root": tmp.root_str(), "level": "folder", "focus": "ui", "max": 1 }),
    );
    assert_eq!(ed["ok"], true, "edges folder: {ed}");
    assert_eq!(ed["level"], "folder");
    assert_eq!(ed["edges"].as_array().unwrap().len(), 1);
    assert_eq!(ed["truncated"], true);
    assert!(ed["total"].as_u64().unwrap() >= 2);
}

#[test]
fn impact_follows_browser_js_window_globals_and_reports_why() {
    let tmp = TempDir::new("win_impact");
    tmp.write(
        "kernel/slots.js",
        "(function (W) {\n  function codeSlot(x) { return x; }\n  W.MeridianSlots = { code: codeSlot };\n})(window);\n",
    );
    tmp.write(
        "fixer/codegen.js",
        "(function () {\n  function pick(lang) { return MeridianSlots.code(lang); }\n  window.MeridianCodegen = { pick: pick };\n})();\n",
    );
    tmp.write(
        "fixer/test/codegentest.js",
        "function testPick() { return MeridianCodegen.pick(\"rust\"); }\n",
    );

    clear_cache(&tmp.path);
    let imp = scan::run(
        "impact",
        &json!({ "root": tmp.root_str(), "files": ["kernel/slots.js"] }),
    );
    assert_eq!(imp["ok"], true, "impact: {imp}");
    let direct = imp["direct"].as_array().unwrap();
    let trans = imp["transitive"].as_array().unwrap();
    let tests = imp["tests"].as_array().unwrap();

    let cg = direct.iter().find(|x| x["file"] == "fixer/codegen.js");
    assert!(cg.is_some(), "expected fixer/codegen.js in direct: {imp}");
    assert_eq!(cg.unwrap()["why"], "MeridianSlots");

    let tg = trans.iter().find(|x| x["file"] == "fixer/test/codegentest.js");
    assert!(tg.is_some(), "expected fixer/test/codegentest.js in transitive: {imp}");
    assert_eq!(tg.unwrap()["why"], "MeridianCodegen");

    assert!(tests.iter().any(|x| x["file"] == "fixer/test/codegentest.js" && x["why"] == "MeridianCodegen"));
}

#[test]
fn index_uses_and_impact_support_max_total_and_truncated() {
    let tmp = TempDir::new("max_trunc");
    tmp.write("base.js", "export function sharedHelper(x) { return x; }\n");
    for i in 0..5 {
        tmp.write(
            &format!("caller_{i}.js"),
            "import { sharedHelper } from \"./base.js\";\nexport function run() { return sharedHelper(1) + sharedHelper(2); }\n",
        );
    }
    for i in 0..4 {
        tmp.write_bytes(&format!("bin_{i}.dat"), &[0, 1, 2, 3]);
    }
    clear_cache(&tmp.path);

    // index with max=2 on skipped
    let idx = scan::run("index", &json!({ "root": tmp.root_str(), "max": 2 }));
    assert_eq!(idx["ok"], true);
    assert_eq!(idx["skipped"].as_array().unwrap().len(), 2);
    assert_eq!(idx["total"], 4);
    assert_eq!(idx["truncated"], true);

    // uses with max=2
    let u = scan::run("uses", &json!({ "root": tmp.root_str(), "name": "sharedHelper", "max": 2 }));
    assert_eq!(u["ok"], true);
    assert_eq!(u["uses"].as_array().unwrap().len(), 2);
    assert!(u["total"].as_u64().unwrap() >= 5);
    assert_eq!(u["total"], u["total_uses"]);
    assert_eq!(u["truncated"], true);

    // impact with max=2
    let imp = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["base.js"], "max": 2 }));
    assert_eq!(imp["ok"], true);
    assert_eq!(imp["direct"].as_array().unwrap().len(), 2);
    assert_eq!(imp["total"], 5);
    assert_eq!(imp["truncated"], true);

    // without max: truncated is false
    let imp_all = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["base.js"] }));
    assert_eq!(imp_all["ok"], true);
    assert_eq!(imp_all["total"], 5);
    assert_eq!(imp_all["truncated"], false);
}

#[test]
fn a_javascript_name_reaches_only_who_can_see_it() {
    let tmp = TempDir::new("js_reach");
    // a script: `file` is its own inner function, `shared` and `W.Look` are everybody's
    tmp.write("look.js", "(function (W) {\n  function file(x) { return x; }\n  W.Look = { file: file };\n})(window);\n");
    tmp.write("base.js", "function shared(a) { return a; }\nfunction test() { return 1; }\n");
    tmp.write("page.js", "function page() { return shared(Look.file(1)); }\n");
    tmp.write("other.js", "function other(file) { return file + 1; }\n");
    tmp.write("rx.js", "var shared = 2;\nfunction rx(o) { return /a/.test(o) + shared + ({ test: 1 }).test; }\n");
    // a module: only who imports it; path and json are the languages' own
    tmp.write("mod.js", "function helper() { return 1; }\nmodule.exports = { helper: helper };\n");
    tmp.write("uses_mod.js", "const path = require(\"path\"), m = require(\"./mod\");\nconsole.log(m.helper(), path);\n");
    tmp.write("no_mod.js", "function go() { return helper(); }\n");
    tmp.write("path.rs", "pub fn join() {}\n");
    tmp.write("deep/path.js", "function joinAll() {}\n");
    tmp.write("deep/json.py", "def loads(): pass\n");
    tmp.write("app.py", "import json\nprint(json)\n");
    tmp.write("deep/near.py", "import json\n");
    clear_cache(&tmp.path);
    let who = |f: &str| -> Vec<String> {
        let r = scan::run("impact", &json!({ "root": tmp.root_str(), "files": [f] }));
        r["direct"].as_array().unwrap().iter().map(|x| x["file"].as_str().unwrap().to_string()).collect()
    };
    assert_eq!(who("look.js"), ["page.js"]);
    assert_eq!(who("base.js"), ["page.js"]);
    assert_eq!(who("mod.js"), ["uses_mod.js"]);
    assert!(who("path.rs").is_empty() && who("deep/path.js").is_empty());
    assert_eq!(who("deep/json.py"), ["deep/near.py"]);
    // the second look comes from the index on disk and says the same
    assert_eq!(who("look.js"), ["page.js"]);
    let e = scan::run("edges", &json!({ "root": tmp.root_str(), "focus": "look.js" }));
    let row = e["edges"].as_array().unwrap().iter().find(|x| x["to"] == "look.js").unwrap().clone();
    assert_eq!((&row["from"], &row["names"]), (&json!("page.js"), &json!(["Look"])));
    tmp.write("test/look.test.js", "Look.file(2);\n");
    let from = |tests: bool| {
        let e = scan::run("edges", &json!({ "root": tmp.root_str(), "tests": tests }));
        e["edges"].as_array().unwrap().iter().any(|x| x["from"] == "test/look.test.js")
    };
    assert!(from(true) && !from(false));
    // what was asked about comes first, however strong the other links are
    tmp.write("big.js", &format!("const m = require(\"./mod\");\n{}", "m.helper();\n".repeat(400)));
    let e = scan::run("edges", &json!({ "root": tmp.root_str(), "focus": "look.js", "max": 1 }));
    assert_eq!(e["edges"][0]["to"], "look.js");
}

#[test]
fn a_name_nobody_defines_gets_the_nearest_ones() {
    let tmp = TempDir::new("near");
    tmp.write("a.py", "def total_price(): pass\ndef add(): pass\n");
    tmp.write("b.py", "def Total_Pirce(): pass\n");
    clear_cache(&tmp.path);
    let near = |n: &str| scan::run("uses", &json!({ "root": tmp.root_str(), "name": n }))["near"].clone();
    assert_eq!(near("total_pirce"), json!([
        { "name": "Total_Pirce", "file": "b.py", "line": 1, "distance": 0 },
        { "name": "total_price", "file": "a.py", "line": 1, "distance": 1 }
    ]));
    assert_eq!(near("dad")[0]["name"], "add");
    assert_eq!((near("total_price"), near("nothing_like_it")), (json!([]), json!([])));
}

#[test]
fn a_name_in_java_rust_and_python_is_reached_the_way_the_language_does() {
    let tmp = TempDir::new("reach");
    tmp.write("j/Governor.java", "package j;\nclass Governor {\n  int net() { return 1; }\n}\n");
    tmp.write("k/Uses.java", "package k;\nclass Uses {\n  int x(j.Governor g) { return g.net(); }\n}\n");
    tmp.write("k/Wire.java", "package k;\nclass Wire {\n  int y(Line l) { return l.net(); }\n}\n");
    tmp.write("one/src/path.rs", "pub fn join_all() {}\n");
    tmp.write("one/src/main.rs", "use crate::path;\nfn main() { path::join_all(); }\n");
    tmp.write("two/src/main.rs", "use std::path::Path;\nfn main() { let _ = Path::new(\"a\"); join_all(); }\n");
    tmp.write("two/src/lib.rs", "use one::path::join_all;\npub fn go() { join_all(); }\n");
    tmp.write("p/prices.py", "class Cart:\n    def total(self):\n        return 1\n");
    tmp.write("p/shop.py", "from p import prices\n\ndef cart():\n    return prices.Cart()\n");
    tmp.write("p/page.py", "from p.shop import cart\nprint(cart().total())\n");
    tmp.write("p/other.py", "def show(x):\n    return x.total()\n");
    clear_cache(&tmp.path);
    let who = |f: &str| -> Vec<String> {
        let r = scan::run("impact", &json!({ "root": tmp.root_str(), "files": [f] }));
        r["direct"].as_array().unwrap().iter().map(|x| x["file"].as_str().unwrap().to_string()).collect()
    };
    assert_eq!(who("j/Governor.java"), ["k/Uses.java"]);
    assert_eq!(who("one/src/path.rs"), ["one/src/main.rs", "two/src/lib.rs"]);
    assert_eq!(who("p/prices.py"), ["p/page.py", "p/shop.py"]);
}

#[test]
fn sight_c_cpp_static_and_header_include_rules() {
    let tmp = TempDir::new("sight_c");
    tmp.write("inc/math.h", "int public_add(int a, int b);\n");
    tmp.write(
        "src/math.c",
        r#"#include "../inc/math.h"
static int secret_helper(int x) { return x + 1; }
int public_add(int a, int b) { return secret_helper(a) + b; }
"#,
    );
    tmp.write(
        "src/user_ok.c",
        r#"#include "../inc/math.h"
int call_ok(void) {
  return public_add(1, 2) + secret_helper(3);
}
"#,
    );
    tmp.write(
        "src/user_no_inc.c",
        "int call_no_inc(void) {\n  return public_add(1, 2);\n}\n",
    );

    clear_cache(&tmp.path);
    let imp = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["src/math.c"] }));
    assert_eq!(imp["ok"], true, "impact: {imp}");
    let direct = imp["direct"].as_array().unwrap();

    // user_ok.c includes math.h which declares public_add -> sees public_add, NOT static secret_helper
    let ok_hit = direct.iter().find(|x| x["file"] == "src/user_ok.c");
    assert!(ok_hit.is_some(), "expected src/user_ok.c in direct: {imp}");
    assert_eq!(ok_hit.unwrap()["why"], "public_add");

    // user_no_inc.c does NOT include math.h -> must NOT see public_add (would fail without C/C++ rule)
    assert!(
        !direct.iter().any(|x| x["file"] == "src/user_no_inc.c"),
        "src/user_no_inc.c must not see public_add without #include: {imp}"
    );

    // A file calling ONLY static secret_helper even with math.h included must NOT see src/math.c
    tmp.write(
        "src/static_only.c",
        "#include \"../inc/math.h\"\nint try_static(void) {\n  return secret_helper(9);\n}\n",
    );
    let imp2 = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["src/math.c"] }));
    let direct2 = imp2["direct"].as_array().unwrap();
    assert!(
        !direct2.iter().any(|x| x["file"] == "src/static_only.c"),
        "static function must not be visible outside its own file: {imp2}"
    );
}

#[test]
fn sight_go_same_package_and_imported_exported_rules() {
    let tmp = TempDir::new("sight_go");
    tmp.write(
        "pkg/util/util.go",
        r#"package util
func ExportedCalc(x int) int { return x * 2 }
func internalHelper(x int) int { return x + 1 }
"#,
    );
    // Same package folder sees unexported internalHelper
    tmp.write(
        "pkg/util/peer.go",
        "package util\nfunc UsePeer(x int) int { return internalHelper(x) }\n",
    );
    // Different folder WITH import sees ExportedCalc
    tmp.write(
        "cmd/app/main.go",
        "package main\nimport \"myproj/pkg/util\"\nfunc Run() int { return util.ExportedCalc(5) }\n",
    );
    // Different folder WITH import calling ONLY lowercase internalHelper must NOT see util.go
    tmp.write(
        "cmd/bad_unexported/bad.go",
        "package bad\nimport \"myproj/pkg/util\"\nfunc Bad() int { return internalHelper(5) }\n",
    );
    // Different folder WITHOUT import calling ExportedCalc must NOT see util.go
    tmp.write(
        "cmd/no_import/noimp.go",
        "package noimp\nfunc NoImp() int { return ExportedCalc(5) }\n",
    );

    clear_cache(&tmp.path);
    let imp = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["pkg/util/util.go"] }));
    assert_eq!(imp["ok"], true, "impact: {imp}");
    let direct = imp["direct"].as_array().unwrap();

    assert!(direct.iter().any(|x| x["file"] == "pkg/util/peer.go"), "same-package peer must see unexported: {imp}");
    assert!(direct.iter().any(|x| x["file"] == "cmd/app/main.go"), "imported package must see ExportedCalc: {imp}");
    assert!(
        !direct.iter().any(|x| x["file"] == "cmd/no_import/noimp.go"),
        "unimported Go file must not see ExportedCalc: {imp}"
    );
    // Uses of unexported internalHelper from another package must not resolve to util.go
    let ar = scan::run(
        "around",
        &json!({ "root": tmp.root_str(), "places": [{ "path": "cmd/bad_unexported/bad.go", "line": 3 }], "budget": 4000 }),
    );
    let items = ar["items"].as_array().unwrap();
    assert!(
        !items.iter().any(|it| it["role"] == "callee" && it["name"] == "internalHelper"),
        "other package must not see unexported Go func even when imported: {ar}"
    );
}

#[test]
fn sight_lua_local_and_require_rules() {
    let tmp = TempDir::new("sight_lua");
    tmp.write(
        "lib/calc.lua",
        r#"local function private_step(x) return x + 1 end
function public_compute(x) return private_step(x) * 2 end
"#,
    );
    tmp.write(
        "app/ok.lua",
        r#"local calc = require("lib.calc")
function run_ok() return public_compute(4) end
"#,
    );
    tmp.write(
        "app/no_req.lua",
        "function run_no_req() return public_compute(4) end\n",
    );
    tmp.write(
        "app/try_local.lua",
        "function run_local() return private_step(4) end\n",
    );

    clear_cache(&tmp.path);
    let imp = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["lib/calc.lua"] }));
    assert_eq!(imp["ok"], true, "impact: {imp}");
    let direct = imp["direct"].as_array().unwrap();

    assert!(direct.iter().any(|x| x["file"] == "app/ok.lua"), "require'd Lua file must be in impact: {imp}");
    assert!(
        !direct.iter().any(|x| x["file"] == "app/no_req.lua"),
        "un-required Lua file must not see public_compute: {imp}"
    );
    assert!(
        !direct.iter().any(|x| x["file"] == "app/try_local.lua"),
        "Lua local function must not be visible outside its own file: {imp}"
    );
}

#[test]
fn sight_ruby_require_and_named_class_rules() {
    let tmp = TempDir::new("sight_ruby");
    tmp.write(
        "lib/formatter.rb",
        r#"class TextFormatter
  def format_text(s)
    s.upcase
  end
end
def loose_ruby_helper(x)
  x
end
"#,
    );
    tmp.write(
        "app/via_req.rb",
        "require_relative \"../lib/formatter\"\ndef run_req; loose_ruby_helper(1); end\n",
    );
    tmp.write(
        "app/via_class.rb",
        "def run_cls; TextFormatter.new.format_text(\"hi\"); end\n",
    );
    tmp.write(
        "app/unlinked.rb",
        "def run_unlinked; loose_ruby_helper(2); end\n",
    );

    clear_cache(&tmp.path);
    let imp = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["lib/formatter.rb"] }));
    assert_eq!(imp["ok"], true, "impact: {imp}");
    let direct = imp["direct"].as_array().unwrap();

    assert!(direct.iter().any(|x| x["file"] == "app/via_req.rb"), "require_relative must see formatter.rb: {imp}");
    assert!(direct.iter().any(|x| x["file"] == "app/via_class.rb"), "naming class TextFormatter must see formatter.rb: {imp}");
    assert!(
        !direct.iter().any(|x| x["file"] == "app/unlinked.rb"),
        "unrequired Ruby file not naming class/module must not see loose_ruby_helper: {imp}"
    );
}

#[test]
fn sight_shell_source_and_run_by_name_rules() {
    let tmp = TempDir::new("sight_sh");
    tmp.write(
        "scripts/lib_env.sh",
        "#!/bin/bash\nfunction setup_env_vars() { echo ok; }\n",
    );
    tmp.write(
        "scripts/sourced.sh",
        "#!/bin/bash\nsource ./lib_env.sh\nsetup_env_vars\n",
    );
    tmp.write(
        "scripts/invoked.sh",
        "#!/bin/bash\nbash ./lib_env.sh\n",
    );
    tmp.write(
        "scripts/unrelated.sh",
        "#!/bin/bash\nsetup_env_vars\n",
    );

    clear_cache(&tmp.path);
    let imp = scan::run("impact", &json!({ "root": tmp.root_str(), "files": ["scripts/lib_env.sh"] }));
    assert_eq!(imp["ok"], true, "impact: {imp}");
    let direct = imp["direct"].as_array().unwrap();

    assert!(direct.iter().any(|x| x["file"] == "scripts/sourced.sh"), "sourced shell script must be in impact: {imp}");
    assert!(direct.iter().any(|x| x["file"] == "scripts/invoked.sh"), "invoked shell script must be in impact: {imp}");
    assert!(
        !direct.iter().any(|x| x["file"] == "scripts/unrelated.sh"),
        "unrelated shell script must not see setup_env_vars without sourcing or running by name: {imp}"
    );
}
