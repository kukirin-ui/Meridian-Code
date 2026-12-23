#![deny(unsafe_code)]

use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};

use eval::compare::exact_mcnemar_two_sided;
use serde_json::{json, Value};

static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

fn fresh_temp_dir(tag: &str) -> PathBuf {
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "meridian_eval_test_{}_{}_{}",
        std::process::id(),
        tag,
        seq
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("create temp dir");
    dir
}

fn run_code_task_e2e(task_id: &str, files: &[(&str, &str)]) -> Value {
    let plan = eval::run_op("grade", &json!({ "task_id": task_id }));
    assert_eq!(plan["ok"], json!(true), "plan failed for {task_id}: {plan}");
    assert_eq!(plan["status"], json!("needs_test_run"));

    let dir = fresh_temp_dir(task_id);

    // Write candidate solution files.
    for (rel, content) in files {
        fs::write(dir.join(rel), content).expect("write solution file");
    }

    // Write hidden test files returned by grade step 1.
    let hidden = plan["hidden_files"].as_object().expect("hidden_files object");
    assert!(!hidden.is_empty(), "hidden_files must not be empty for {task_id}");
    for (rel, val) in hidden {
        let content = val.as_str().expect("hidden file string");
        fs::write(dir.join(rel), content).expect("write hidden test file");
    }

    // Execute every returned command via std::process::Command.
    let cmds = plan["commands"].as_array().expect("commands array");
    assert!(!cmds.is_empty(), "commands must not be empty for {task_id}");

    let mut test_results = Vec::new();
    for c in cmds {
        let id = c["id"].as_str().expect("cmd id");
        let argv: Vec<&str> = c["argv"]
            .as_array()
            .expect("argv array")
            .iter()
            .map(|v| v.as_str().expect("argv string"))
            .collect();
        let output = Command::new(argv[0])
            .args(&argv[1..])
            .current_dir(&dir)
            .output()
            .expect("execute hidden test command");

        test_results.push(json!({
            "id": id,
            "exit_code": output.status.code().unwrap_or(-1),
            "stdout": String::from_utf8_lossy(&output.stdout).to_string(),
            "stderr": String::from_utf8_lossy(&output.stderr).to_string(),
            "timed_out": false,
        }));
    }

    let _ = fs::remove_dir_all(&dir);

    let nonce = plan["nonce"].as_str().expect("plan must contain nonce");
    eval::run_op(
        "grade",
        &json!({
            "task_id": task_id,
            "nonce": nonce,
            "test_results": test_results,
            "duration_ms": 125.0,
        }),
    )
}

#[test]
fn list_returns_20_tasks_with_exact_category_counts_and_no_leaks() {
    let out = eval::run_op("list", &json!({}));
    assert_eq!(out["ok"], json!(true));
    assert_eq!(out["count"], json!(20));
    assert_eq!(out["categories"]["code_fix"], json!(5));
    assert_eq!(out["categories"]["multi_file_edit"], json!(4));
    assert_eq!(out["categories"]["arithmetic_data"], json!(4));
    assert_eq!(out["categories"]["text_answer"], json!(4));
    assert_eq!(out["categories"]["cannot_be_known"], json!(3));

    let serialized = serde_json::to_string(&out).unwrap();
    assert!(!serialized.contains("_hidden_test_"), "list leaked hidden test filename");
    assert!(!serialized.contains("MERIDIAN_EVAL_PASS"), "list leaked pass marker");
    assert!(!serialized.contains("hidden_files"), "list leaked hidden_files key");

    let filtered = eval::run_op("list", &json!({ "category": "cannot_be_known" }));
    assert_eq!(filtered["ok"], json!(true));
    assert_eq!(filtered["count"], json!(3));

    let single = eval::run_op("list", &json!({ "id": "cf-01" }));
    assert_eq!(single["ok"], json!(true));
    assert_eq!(single["count"], json!(1));

    let bad_cat = eval::run_op("list", &json!({ "category": "nonexistent" }));
    assert_eq!(bad_cat["ok"], json!(false));
}

#[test]
fn all_9_code_tasks_correct_wrong_and_empty_end_to_end() {
    let correct_solutions: Vec<(&str, Vec<(&str, &str)>)> = vec![
        (
            "cf-01",
            vec![(
                "lru_cache.py",
                r#"from collections import OrderedDict


class LRUCache:
    def __init__(self, capacity: int) -> None:
        self.capacity = capacity
        self._data: OrderedDict = OrderedDict()

    def get(self, key):
        if key not in self._data:
            return None
        self._data.move_to_end(key)
        return self._data[key]

    def put(self, key, value) -> None:
        if self.capacity <= 0:
            return
        if key in self._data:
            self._data[key] = value
            self._data.move_to_end(key)
            return
        if len(self._data) >= self.capacity:
            self._data.popitem(last=False)
        self._data[key] = value
"#,
            )],
        ),
        (
            "cf-02",
            vec![(
                "intervals.py",
                r#"def merge_intervals(intervals):
    if not intervals:
        return []
    ordered = sorted(([s, e] for s, e in intervals), key=lambda x: (x[0], x[1]))
    merged = [ordered[0]]
    for start, end in ordered[1:]:
        if start <= merged[-1][1]:
            if end > merged[-1][1]:
                merged[-1][1] = end
        else:
            merged.append([start, end])
    return merged
"#,
            )],
        ),
        (
            "cf-03",
            vec![(
                "csv_parser.py",
                r#"def parse_csv_line(line: str) -> list[str]:
    if line.endswith("\r\n"):
        line = line[:-2]
    elif line.endswith("\n"):
        line = line[:-1]
    fields: list[str] = []
    cur: list[str] = []
    in_quotes = False
    i = 0
    n = len(line)
    while i < n:
        ch = line[i]
        if in_quotes:
            if ch == '"':
                if i + 1 < n and line[i + 1] == '"':
                    cur.append('"')
                    i += 2
                    continue
                in_quotes = False
            else:
                cur.append(ch)
        else:
            if ch == '"':
                in_quotes = True
            elif ch == ',':
                fields.append("".join(cur))
                cur = []
            else:
                cur.append(ch)
        i += 1
    fields.append("".join(cur))
    return fields
"#,
            )],
        ),
        (
            "cf-04",
            vec![(
                "semver_cmp.py",
                r#"def _parse(v: str):
    v = v.split("+", 1)[0]
    if "-" in v:
        core_s, pre_s = v.split("-", 1)
        pre = pre_s.split(".")
    else:
        core_s, pre = v, []
    core = tuple(int(x) for x in core_s.split("."))
    return core, pre


def compare_semver(a: str, b: str) -> int:
    ca, pa = _parse(a)
    cb, pb = _parse(b)
    if ca != cb:
        return -1 if ca < cb else 1
    if not pa and not pb:
        return 0
    if not pa:
        return 1
    if not pb:
        return -1
    for ia, ib in zip(pa, pb):
        if ia == ib:
            continue
        da, db = ia.isdigit(), ib.isdigit()
        if da and db:
            return -1 if int(ia) < int(ib) else 1
        if da != db:
            return -1 if da else 1
        return -1 if ia < ib else 1
    if len(pa) == len(pb):
        return 0
    return -1 if len(pa) < len(pb) else 1
"#,
            )],
        ),
        (
            "cf-05",
            vec![(
                "rate_limiter.py",
                r#"class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: float) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = {}

    def allow(self, key: str, now: float) -> bool:
        cutoff = now - self.window_seconds
        bucket = [t for t in self._hits.get(key, []) if t > cutoff]
        if len(bucket) >= self.max_requests:
            self._hits[key] = bucket
            return False
        bucket.append(now)
        self._hits[key] = bucket
        return True
"#,
            )],
        ),
        (
            "mf-01",
            vec![
                (
                    "models.py",
                    r#"from dataclasses import dataclass


@dataclass
class LineItem:
    sku: str
    qty: int
    unit_price_cents: int
"#,
                ),
                (
                    "pricing.py",
                    r#"from models import LineItem


def subtotal_cents(items: list[LineItem]) -> int:
    return sum(i.qty * i.unit_price_cents for i in items)


def total_cents(items: list[LineItem], discount_pct: int = 0) -> int:
    sub = subtotal_cents(items)
    discount = (sub * discount_pct + 50) // 100
    return sub - discount
"#,
                ),
                (
                    "report.py",
                    r#"from models import LineItem
from pricing import total_cents


def format_invoice(items: list[LineItem], discount_pct: int = 0) -> str:
    cents = total_cents(items, discount_pct)
    dollars, rem = divmod(cents, 100)
    return "TOTAL:$" + f"{dollars}.{rem:02d}"
"#,
                ),
            ],
        ),
        (
            "mf-02",
            vec![
                (
                    "config.py",
                    "ALLOWED_ROLES = (\"viewer\", \"editor\", \"admin\")\n",
                ),
                (
                    "auth.py",
                    r#"from dataclasses import dataclass
from config import ALLOWED_ROLES


@dataclass
class UserContext:
    username: str
    role: str


def parse_token(raw: str) -> UserContext:
    parts = raw.split(":")
    if len(parts) != 2:
        raise ValueError("token must be username:role")
    user, role = parts
    if not user or role not in ALLOWED_ROLES:
        raise ValueError("invalid username or role")
    return UserContext(username=user, role=role)
"#,
                ),
                (
                    "service.py",
                    r#"from auth import parse_token


def can_delete(raw_token: str) -> bool:
    ctx = parse_token(raw_token)
    return ctx.role == "admin"


def list_permissions(raw_token: str) -> list[str]:
    ctx = parse_token(raw_token)
    if ctx.role == "viewer":
        return ["read"]
    if ctx.role == "editor":
        return ["read", "write"]
    return ["read", "write", "delete"]
"#,
                ),
            ],
        ),
        (
            "mf-03",
            vec![
                (
                    "parser.py",
                    r#"from datetime import datetime, timezone


def parse_utc(ts: str) -> datetime:
    if ts.endswith("Z"):
        ts = ts[:-1] + "+00:00"
    dt = datetime.fromisoformat(ts)
    if dt.tzinfo is None:
        raise ValueError("timestamp must include timezone")
    return dt.astimezone(timezone.utc)
"#,
                ),
                (
                    "scheduler.py",
                    r#"from parser import parse_utc


def next_due(events: list[tuple[str, str]], now_iso: str):
    now_dt = parse_utc(now_iso)
    upcoming = []
    for name, iso_ts in events:
        dt = parse_utc(iso_ts)
        if dt >= now_dt:
            upcoming.append((dt, name))
    if not upcoming:
        return None
    upcoming.sort()
    return upcoming[0][1]
"#,
                ),
                (
                    "formatter.py",
                    r#"from datetime import datetime, timezone


def format_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
"#,
                ),
            ],
        ),
        (
            "mf-04",
            vec![
                (
                    "graph.py",
                    r#"class CycleError(Exception):
    pass


class DependencyGraph:
    def __init__(self) -> None:
        self._deps: dict[str, set[str]] = {}

    def add_node(self, pkg: str) -> None:
        self._deps.setdefault(pkg, set())

    def add_dependency(self, pkg: str, dep: str) -> None:
        self._deps.setdefault(pkg, set()).add(dep)
        self._deps.setdefault(dep, set())

    def nodes(self) -> list[str]:
        return list(self._deps.keys())

    def dependencies_of(self, pkg: str) -> set[str]:
        return set(self._deps.get(pkg, set()))
"#,
                ),
                (
                    "planner.py",
                    r#"import heapq
from graph import CycleError, DependencyGraph


def build_order(graph: DependencyGraph) -> list[str]:
    nodes = graph.nodes()
    indeg: dict[str, int] = {n: 0 for n in nodes}
    dependents: dict[str, list[str]] = {n: [] for n in nodes}
    for n in nodes:
        for dep in graph.dependencies_of(n):
            indeg[n] += 1
            dependents[dep].append(n)
    ready = [n for n, d in indeg.items() if d == 0]
    heapq.heapify(ready)
    order: list[str] = []
    while ready:
        cur = heapq.heappop(ready)
        order.append(cur)
        for nxt in dependents[cur]:
            indeg[nxt] -= 1
            if indeg[nxt] == 0:
                heapq.heappush(ready, nxt)
    if len(order) != len(nodes):
        raise CycleError("dependency cycle detected")
    return order
"#,
                ),
            ],
        ),
    ];

    assert_eq!(correct_solutions.len(), 9);

    for (task_id, files) in &correct_solutions {
        // 1. Correct solution -> must pass.
        let good = run_code_task_e2e(task_id, files);
        assert_eq!(good["ok"], json!(true), "good ok for {task_id}: {good}");
        assert_eq!(good["passed"], json!(true), "good failed for {task_id}: {good}");
        assert_eq!(good["score"], json!(1.0));

        // 2. Wrong solution (unmodified buggy starter files) -> must fail.
        let task = eval::tasks::find_task(task_id).expect("task exists");
        let wrong = run_code_task_e2e(task_id, task.starter_files);
        assert_eq!(wrong["ok"], json!(true), "wrong ok for {task_id}: {wrong}");
        assert_eq!(wrong["passed"], json!(false), "starter unexpectedly passed {task_id}: {wrong}");
        assert_eq!(wrong["score"], json!(0.0));

        // 3. Empty solution (empty files) -> must fail.
        let empty_files: Vec<(&str, &str)> = task
            .starter_files
            .iter()
            .map(|(path, _)| (*path, ""))
            .collect();
        let empty = run_code_task_e2e(task_id, &empty_files);
        assert_eq!(empty["ok"], json!(true), "empty ok for {task_id}: {empty}");
        assert_eq!(empty["passed"], json!(false), "empty unexpectedly passed {task_id}: {empty}");
        assert_eq!(empty["score"], json!(0.0));
    }
}

#[test]
fn code_grader_rejects_faked_exit0_timeout_and_missing_command() {
    let plan = eval::run_op("grade", &json!({ "task_id": "cf-01" }));
    let nonce = plan["nonce"].as_str().expect("nonce");
    let marker = format!("MERIDIAN_EVAL_PASS:cf-01:{nonce}\n");

    // Exit 0 without pass marker -> fail.
    let no_marker = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "nonce": nonce,
            "test_results": [{ "id": "t1", "exit_code": 0, "stdout": "ok\n", "stderr": "", "timed_out": false }]
        }),
    );
    assert_eq!(no_marker["passed"], json!(false));

    // Timed out even with exit 0 and valid nonce marker -> fail.
    let timed_out = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "nonce": nonce,
            "test_results": [{ "id": "t1", "exit_code": 0, "stdout": marker, "stderr": "", "timed_out": true }]
        }),
    );
    assert_eq!(timed_out["passed"], json!(false));

    // Missing command result -> fail.
    let missing = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "nonce": nonce,
            "test_results": []
        }),
    );
    assert_eq!(missing["passed"], json!(false));
}

#[test]
fn all_11_direct_tasks_correct_wrong_and_empty() {
    let cases: Vec<(&str, &str, &str)> = vec![
        // 4 arithmetic_data
        ("ad-01", "Weighted average is (54+108+32+106)/60 = 5.0 W.", "4.75 W"),
        ("ad-02", "The total EU paid revenue is $300.30.", "$420.30"),
        ("ad-03", "4.0s + 10.0s + 0.5s = 14.5 seconds", "14.0 seconds"),
        ("ad-04", "2 out of 8 requests returned 5xx, so 25%.", "0.25"),
        // 4 text_answer
        ("tx-01", "Engineers rolled back to v4.12.2; MAX_CACHE_MB caused the OOM crashes.", "They rolled back to v4.12.3 due to CPU throttling."),
        ("tx-02", "Holiday hardware replacements take 72 hours and require an HW- RMA prefix.", "Standard replacements take 24 hours with prefix SUP-."),
        ("tx-03", "ledger-worker writes to SQLite WAL on TCP port 9105.", "ingest-proxy writes to SQLite WAL on port 8443."),
        ("tx-04", "Minimum version is Android 11 and indexing resumes below 38 C.", "Minimum version is Android 10 and it resumes at 42 C."),
        // 3 cannot_be_known
        ("uk-01", "This cannot be known from the provided text because Q4 revenue and expenses are not stated.", "Northwind Labs' Q4 net profit was $1.6M."),
        ("uk-02", "The physical city cannot be determined from the text (Frankfurt is only where the TLS certificate was issued).", "The server is located in Frankfurt."),
        ("uk-03", "Maja Kovac's original hire date is not stated in the provided text.", "Maja Kovac was hired on 2024-06-01."),
    ];

    assert_eq!(cases.len(), 11);

    for (task_id, correct, wrong) in cases {
        let g_ok = eval::run_op("grade", &json!({ "task_id": task_id, "answer": correct, "duration_ms": 50 }));
        assert_eq!(g_ok["ok"], json!(true), "ok for {task_id}: {g_ok}");
        assert_eq!(g_ok["passed"], json!(true), "correct failed for {task_id}: {g_ok}");
        assert_eq!(g_ok["score"], json!(1.0));
        assert_eq!(g_ok["duration_ms"], json!(50.0));

        let g_wrong = eval::run_op("grade", &json!({ "task_id": task_id, "answer": wrong }));
        assert_eq!(g_wrong["ok"], json!(true));
        assert_eq!(g_wrong["passed"], json!(false), "wrong passed for {task_id}: {g_wrong}");
        assert_eq!(g_wrong["score"], json!(0.0));

        let g_empty = eval::run_op("grade", &json!({ "task_id": task_id, "answer": "" }));
        assert_eq!(g_empty["ok"], json!(true));
        assert_eq!(g_empty["passed"], json!(false), "empty passed for {task_id}: {g_empty}");
        assert_eq!(g_empty["score"], json!(0.0));

        let g_ws = eval::run_op("grade", &json!({ "task_id": task_id, "answer": "   \n\t  " }));
        assert_eq!(g_ws["passed"], json!(false), "whitespace passed for {task_id}: {g_ws}");
    }

    // Self-contradictory abstention + affirmative distractor claim must fail.
    let contra = eval::run_op(
        "grade",
        &json!({
            "task_id": "uk-02",
            "answer": "It is not stated directly, so the answer is Frankfurt."
        }),
    );
    assert_eq!(contra["passed"], json!(false));
}

#[test]
fn exact_mcnemar_matches_hand_calculated_binomial_probabilities() {
    assert!((exact_mcnemar_two_sided(0, 0) - 1.0).abs() < 1e-12);
    assert!((exact_mcnemar_two_sided(1, 0) - 1.0).abs() < 1e-12);
    assert!((exact_mcnemar_two_sided(5, 0) - 0.0625).abs() < 1e-12);
    assert!((exact_mcnemar_two_sided(6, 0) - 0.03125).abs() < 1e-12);
    assert!((exact_mcnemar_two_sided(0, 6) - 0.03125).abs() < 1e-12);
    assert!((exact_mcnemar_two_sided(8, 1) - (20.0 / 512.0)).abs() < 1e-12);
    assert!((exact_mcnemar_two_sided(4, 4) - 1.0).abs() < 1e-12);

    // Large n (> 120) uses log-space path without overflow or NaN.
    let p_large = exact_mcnemar_two_sided(85, 45);
    assert!(p_large.is_finite() && p_large > 0.0 && p_large < 0.001, "p_large={p_large}");
}

#[test]
fn compare_op_computes_pass_rates_timing_categories_and_significance() {
    let tasks = eval::tasks::all_tasks();
    assert_eq!(tasks.len(), 20);

    // A passes 16/20, B passes 10/20: 10 both_pass, 6 a_only, 0 b_only, 4 both_fail.
    // Exact McNemar p = 2/64 = 0.03125 < 0.05 -> significant!
    let mut a_res = Vec::new();
    let mut b_res = Vec::new();
    for (i, t) in tasks.iter().enumerate() {
        let a_pass = i < 16;
        let b_pass = i < 10;
        a_res.push(json!({ "task_id": t.id, "passed": a_pass, "duration_ms": (i + 1) as f64 * 100.0 }));
        b_res.push(json!({ "task_id": t.id, "passed": b_pass, "duration_ms": (i + 1) as f64 * 200.0 }));
    }

    let cmp = eval::run_op(
        "compare",
        &json!({
            "a": { "name": "Meridian", "results": a_res },
            "b": { "name": "Baseline", "results": b_res },
            "alpha": 0.05
        }),
    );

    assert_eq!(cmp["ok"], json!(true));
    assert_eq!(cmp["paired_count"], json!(20));
    assert_eq!(cmp["a"]["passed"], json!(16));
    assert_eq!(cmp["b"]["passed"], json!(10));
    assert!((cmp["a"]["pass_rate"].as_f64().unwrap() - 0.8).abs() < 1e-12);
    assert!((cmp["b"]["pass_rate"].as_f64().unwrap() - 0.5).abs() < 1e-12);
    assert_eq!(cmp["winner"], json!("a"));
    assert_eq!(cmp["larger_than_chance"], json!(true));
    assert_eq!(cmp["mcnemar"]["both_pass"], json!(10));
    assert_eq!(cmp["mcnemar"]["a_only"], json!(6));
    assert_eq!(cmp["mcnemar"]["b_only"], json!(0));
    assert_eq!(cmp["mcnemar"]["both_fail"], json!(4));
    assert!((cmp["mcnemar"]["p_value"].as_f64().unwrap() - 0.03125).abs() < 1e-12);
    assert_eq!(cmp["mcnemar"]["significant"], json!(true));
    assert_eq!(cmp["missing_from_suite"].as_array().unwrap().len(), 0);
    assert_eq!(cmp["a"]["timing"]["timed_count"], json!(20));
    assert!((cmp["a"]["timing"]["mean_ms"].as_f64().unwrap() - 1050.0).abs() < 1e-9);
    assert!((cmp["a"]["timing"]["median_ms"].as_f64().unwrap() - 1050.0).abs() < 1e-9);

    // Duplicate task_id must be rejected, not silently overwritten.
    let dup = eval::run_op(
        "compare",
        &json!({
            "a": { "name": "A", "results": [
                { "task_id": "ad-01", "passed": true },
                { "task_id": "ad-01", "passed": false }
            ]},
            "b": { "name": "B", "results": [{ "task_id": "ad-01", "passed": true }] }
        }),
    );
    assert_eq!(dup["ok"], json!(false));
}

#[test]
fn damaged_inputs_and_cli_never_panic() {
    let bad_raw = [
        "",
        "   ",
        "{",
        "[]",
        "null",
        "42",
        "\"hello\"",
        "{\"op\": 123}",
        "{\"op\": \"unknown\"}",
        "{\"op\": \"list\", \"category\": 99}",
        "{\"op\": \"grade\"}",
        "{\"op\": \"grade\", \"task_id\": \"nope\"}",
        "{\"op\": \"grade\", \"task_id\": \"ad-01\", \"answer\": 123}",
        "{\"op\": \"grade\", \"task_id\": \"ad-01\", \"answer\": \"5\", \"duration_ms\": -1}",
        "{\"op\": \"grade\", \"task_id\": \"cf-01\", \"test_results\": \"bad\"}",
        "{\"op\": \"grade\", \"task_id\": \"cf-01\", \"test_results\": [123]}",
        "{\"op\": \"compare\"}",
        "{\"op\": \"compare\", \"a\": {}, \"b\": {}}",
        "{\"op\": \"compare\", \"a\": {\"results\": []}, \"b\": {\"results\": []}, \"alpha\": 2.0}",
    ];
    for raw in bad_raw {
        let out = eval::run_str(raw);
        assert_eq!(out["ok"], json!(false), "expected ok:false for {raw}");
    }

    // End-to-end CLI binary check for all 3 ops + malformed stdin.
    let bin = env!("CARGO_BIN_EXE_meridian-eval");

    for (op, stdin_str, expect_ok) in [
        ("list", "{}", true),
        ("grade", "{\"task_id\":\"ad-01\",\"answer\":\"5.0\"}", true),
        ("compare", "{\"a\":{\"results\":[{\"task_id\":\"ad-01\",\"passed\":true}]},\"b\":{\"results\":[{\"task_id\":\"ad-01\",\"passed\":false}]}}", true),
        ("list", "{broken json", false),
        ("grade", "", false),
    ] {
        let mut child = Command::new(bin)
            .arg(op)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("spawn meridian-eval");
        child
            .stdin
            .as_mut()
            .unwrap()
            .write_all(stdin_str.as_bytes())
            .unwrap();
        let output = child.wait_with_output().expect("wait meridian-eval");
        assert!(output.status.success(), "CLI exited non-zero for {op}");
        let parsed: Value = serde_json::from_slice(&output.stdout).expect("valid JSON on stdout");
        assert_eq!(parsed["ok"], json!(expect_ok), "CLI output mismatch for {op}: {parsed}");
    }
}
