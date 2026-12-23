#![deny(unsafe_code)]
//! The 20 fixed benchmark tasks across 5 categories:
//! - 5 `code_fix` (`cf-01`..`cf-05`)
//! - 4 `multi_file_edit` (`mf-01`..`mf-04`)
//! - 4 `arithmetic_data` (`ad-01`..`ad-04`)
//! - 4 `text_answer` (`tx-01`..`tx-04`)
//! - 3 `cannot_be_known` (`uk-01`..`uk-03`)

use serde_json::{json, Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Category {
    CodeFix,
    MultiFileEdit,
    ArithmeticData,
    TextAnswer,
    CannotBeKnown,
}

impl Category {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::CodeFix => "code_fix",
            Self::MultiFileEdit => "multi_file_edit",
            Self::ArithmeticData => "arithmetic_data",
            Self::TextAnswer => "text_answer",
            Self::CannotBeKnown => "cannot_be_known",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "code_fix" => Some(Self::CodeFix),
            "multi_file_edit" => Some(Self::MultiFileEdit),
            "arithmetic_data" => Some(Self::ArithmeticData),
            "text_answer" => Some(Self::TextAnswer),
            "cannot_be_known" => Some(Self::CannotBeKnown),
            _ => None,
        }
    }

    pub const ALL: [Self; 5] = [
        Self::CodeFix,
        Self::MultiFileEdit,
        Self::ArithmeticData,
        Self::TextAnswer,
        Self::CannotBeKnown,
    ];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GradingMode {
    HiddenTests,
    Direct,
}

impl GradingMode {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::HiddenTests => "hidden_tests",
            Self::Direct => "direct",
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct CommandSpec {
    pub id: &'static str,
    pub argv: &'static [&'static str],
    pub cmd: &'static str,
    pub pass_marker_prefix: &'static str,
}

#[derive(Debug, Clone, Copy)]
pub enum DirectSpec {
    Numeric {
        expected: f64,
        tolerance: f64,
    },
    TextFacts {
        /// Every inner slice is a synonym group; at least one synonym from EACH
        /// group must appear in the normalized answer.
        required_groups: &'static [&'static [&'static str]],
        /// Contradictory wrong answers that fail grading if present.
        forbidden_tokens: &'static [&'static str],
    },
    CannotBeKnown {
        /// Tempting distractor values from the prompt; affirmative claims of these
        /// contradicting abstention must fail.
        distractors: &'static [&'static str],
    },
}

#[derive(Debug, Clone, Copy)]
pub struct TaskSpec {
    pub id: &'static str,
    pub category: Category,
    pub title: &'static str,
    pub prompt: &'static str,
    pub grading_mode: GradingMode,
    pub starter_files: &'static [(&'static str, &'static str)],
    pub hidden_files: &'static [(&'static str, &'static str)],
    pub commands: &'static [CommandSpec],
    pub direct: Option<DirectSpec>,
}

pub fn all_tasks() -> &'static [TaskSpec] {
    TASKS
}

pub fn find_task(id: &str) -> Option<&'static TaskSpec> {
    TASKS.iter().find(|t| t.id == id)
}

/// Op list: returns the 20 fixed tasks (or filtered subset) WITHOUT leaking
/// hidden test files, hidden test commands, pass markers, or expected answers.
pub fn list_tasks(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return json!({ "ok": false, "why": "list input must be a JSON object" });
    };

    let cat_filter = match obj.get("category") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => match Category::parse(s) {
            Some(c) => Some(c),
            None => {
                return json!({
                    "ok": false,
                    "why": format!(
                        "unknown category '{s}' (expected: code_fix, multi_file_edit, arithmetic_data, text_answer, cannot_be_known)"
                    )
                });
            }
        },
        Some(_) => {
            return json!({ "ok": false, "why": "'category' filter must be a string" });
        }
    };

    let id_filter = match obj.get("id") {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s.as_str()),
        Some(_) => {
            return json!({ "ok": false, "why": "'id' filter must be a string" });
        }
    };

    let mut counts = Map::new();
    for c in Category::ALL {
        counts.insert(c.as_str().to_string(), json!(0usize));
    }

    let mut out_tasks = Vec::new();
    for task in TASKS {
        if let Some(c) = cat_filter {
            if task.category != c {
                continue;
            }
        }
        if let Some(id) = id_filter {
            if task.id != id {
                continue;
            }
        }

        let key = task.category.as_str();
        if let Some(v) = counts.get_mut(key) {
            let n = v.as_u64().unwrap_or(0) + 1;
            *v = json!(n);
        }

        let mut files_map = Map::new();
        for (path, content) in task.starter_files {
            files_map.insert((*path).to_string(), Value::String((*content).to_string()));
        }

        let mut entry = Map::new();
        entry.insert("id".to_string(), json!(task.id));
        entry.insert("category".to_string(), json!(task.category.as_str()));
        entry.insert("title".to_string(), json!(task.title));
        entry.insert("prompt".to_string(), json!(task.prompt));
        entry.insert("grading_mode".to_string(), json!(task.grading_mode.as_str()));
        if !files_map.is_empty() {
            entry.insert("files".to_string(), Value::Object(files_map));
        }
        out_tasks.push(Value::Object(entry));
    }

    json!({
        "ok": true,
        "count": out_tasks.len(),
        "categories": Value::Object(counts),
        "tasks": out_tasks,
    })
}

static TASKS: &[TaskSpec] = &[
    // =========================================================================
    // 1. CODE FIXES (5 tasks: cf-01 .. cf-05)
    // =========================================================================
    TaskSpec {
        id: "cf-01",
        category: Category::CodeFix,
        title: "Fix LRU cache recency update and zero-capacity handling",
        prompt: "Fix LRUCache in lru_cache.py: (1) put() on an existing key must update its value and mark it as most recently used, (2) get() on a missing key must return None without modifying the cache, and (3) capacity <= 0 must be treated as a valid empty cache where put() is a no-op and get() returns None.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[(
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
        if key in self._data:
            self._data[key] = value
            return
        if len(self._data) >= self.capacity:
            self._data.popitem(last=False)
        self._data[key] = value
"#,
        )],
        hidden_files: &[(
            "_hidden_test_cf01.py",
            r#"import sys
import unittest
from lru_cache import LRUCache


class TestCF01(unittest.TestCase):
    def test_put_existing_refreshes_recency(self):
        c = LRUCache(2)
        c.put("a", 1)
        c.put("b", 2)
        c.put("a", 10)
        c.put("c", 3)
        self.assertEqual(c.get("a"), 10)
        self.assertIsNone(c.get("b"))
        self.assertEqual(c.get("c"), 3)

    def test_get_refreshes_recency(self):
        c = LRUCache(2)
        c.put("x", 1)
        c.put("y", 2)
        self.assertEqual(c.get("x"), 1)
        c.put("z", 3)
        self.assertIsNone(c.get("y"))
        self.assertEqual(c.get("x"), 1)
        self.assertEqual(c.get("z"), 3)

    def test_zero_capacity_noop(self):
        c = LRUCache(0)
        c.put("a", 1)
        self.assertIsNone(c.get("a"))

    def test_negative_capacity_noop(self):
        c = LRUCache(-3)
        c.put("a", 1)
        self.assertIsNone(c.get("a"))

    def test_capacity_one(self):
        c = LRUCache(1)
        c.put("k1", "v1")
        c.put("k1", "v1b")
        self.assertEqual(c.get("k1"), "v1b")
        c.put("k2", "v2")
        self.assertIsNone(c.get("k1"))
        self.assertEqual(c.get("k2"), "v2")


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestCF01)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 5:
        print("MERIDIAN_EVAL_PASS:cf-01:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_cf01.py"],
            cmd: "python3 _hidden_test_cf01.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:cf-01:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "cf-02",
        category: Category::CodeFix,
        title: "Fix interval merging for unsorted, touching, and nested ranges",
        prompt: "Fix merge_intervals(intervals) in intervals.py. It receives a list of [start, end] integer pairs (with start <= end) and must return a new sorted list of merged non-overlapping intervals without mutating the input list. Touching intervals such as [1, 3] and [3, 5] must be merged into [1, 5].",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[(
            "intervals.py",
            r#"def merge_intervals(intervals):
    if not intervals:
        return []
    intervals.sort(key=lambda x: x[1])
    merged = [intervals[0]]
    for start, end in intervals[1:]:
        if start < merged[-1][1]:
            merged[-1][1] = end
        else:
            merged.append([start, end])
    return merged
"#,
        )],
        hidden_files: &[(
            "_hidden_test_cf02.py",
            r#"import sys
import unittest
from intervals import merge_intervals


class TestCF02(unittest.TestCase):
    def test_empty_and_single(self):
        self.assertEqual(merge_intervals([]), [])
        self.assertEqual(merge_intervals([[4, 9]]), [[4, 9]])

    def test_touching_intervals(self):
        self.assertEqual(merge_intervals([[1, 3], [3, 5], [5, 8]]), [[1, 8]])

    def test_nested_and_unsorted(self):
        data = [[5, 6], [1, 10], [2, 4], [12, 15], [10, 11]]
        snap = [list(x) for x in data]
        self.assertEqual(merge_intervals(data), [[1, 11], [12, 15]])
        self.assertEqual(data, snap)

    def test_negative_coordinates(self):
        self.assertEqual(
            merge_intervals([[-10, -5], [-6, -1], [0, 2], [-1, 0]]),
            [[-10, 2]],
        )


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestCF02)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 4:
        print("MERIDIAN_EVAL_PASS:cf-02:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_cf02.py"],
            cmd: "python3 _hidden_test_cf02.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:cf-02:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "cf-03",
        category: Category::CodeFix,
        title: "Fix RFC 4180 CSV line parser for quoted commas and escaped quotes",
        prompt: "Fix parse_csv_line(line) in csv_parser.py so it parses a single CSV record into a list of field strings according to RFC 4180: handle double-quoted fields containing commas, doubled double-quotes (\"\") inside quoted fields unescaped to a single \", leading/middle/trailing empty fields, and strip a single trailing \\r\\n or \\n if present.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[(
            "csv_parser.py",
            r#"def parse_csv_line(line: str) -> list[str]:
    return line.strip().split(",")
"#,
        )],
        hidden_files: &[(
            "_hidden_test_cf03.py",
            r#"import sys
import unittest
from csv_parser import parse_csv_line


class TestCF03(unittest.TestCase):
    def test_plain_fields(self):
        self.assertEqual(parse_csv_line("a,b,c\r\n"), ["a", "b", "c"])

    def test_quoted_commas_and_spaces(self):
        self.assertEqual(
            parse_csv_line('1,"Zagreb, HR","  keep spaces  ",42'),
            ["1", "Zagreb, HR", "  keep spaces  ", "42"],
        )

    def test_escaped_quotes(self):
        self.assertEqual(
            parse_csv_line('"say ""hello""",plain,"a""""b"'),
            ['say "hello"', "plain", 'a""b'],
        )

    def test_empty_fields(self):
        self.assertEqual(parse_csv_line(",a,,b,\n"), ["", "a", "", "b", ""])

    def test_empty_quoted_field(self):
        self.assertEqual(parse_csv_line('"",x,""'), ["", "x", ""])


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestCF03)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 5:
        print("MERIDIAN_EVAL_PASS:cf-03:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_cf03.py"],
            cmd: "python3 _hidden_test_cf03.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:cf-03:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "cf-04",
        category: Category::CodeFix,
        title: "Fix semantic version comparator (numeric parts, pre-release, build metadata)",
        prompt: "Fix compare_semver(a, b) in semver_cmp.py to return -1 if a < b, 0 if a == b, and 1 if a > b per SemVer 2.0.0: compare major/minor/patch numerically, ignore +build metadata, treat a release version as greater than any pre-release of the same core version, and compare dot-separated pre-release identifiers numerically when both are digits (numeric < alphanumeric, shorter list < longer list when all preceding identifiers match).",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[(
            "semver_cmp.py",
            r#"def compare_semver(a: str, b: str) -> int:
    if a == b:
        return 0
    return -1 if a < b else 1
"#,
        )],
        hidden_files: &[(
            "_hidden_test_cf04.py",
            r#"import sys
import unittest
from semver_cmp import compare_semver


class TestCF04(unittest.TestCase):
    def test_numeric_core(self):
        self.assertEqual(compare_semver("1.10.0", "1.2.0"), 1)
        self.assertEqual(compare_semver("2.0.0", "10.0.0"), -1)

    def test_release_vs_prerelease(self):
        self.assertEqual(compare_semver("1.0.0", "1.0.0-rc.1"), 1)
        self.assertEqual(compare_semver("1.0.0-alpha", "1.0.0"), -1)

    def test_prerelease_ordering(self):
        self.assertEqual(compare_semver("1.0.0-alpha.2", "1.0.0-alpha.10"), -1)
        self.assertEqual(compare_semver("1.0.0-1", "1.0.0-alpha"), -1)
        self.assertEqual(compare_semver("1.0.0-alpha", "1.0.0-alpha.1"), -1)

    def test_build_metadata_ignored(self):
        self.assertEqual(compare_semver("1.2.3+build.1", "1.2.3+build.99"), 0)
        self.assertEqual(compare_semver("1.2.3-beta.1+exp.1", "1.2.3-beta.1+exp.2"), 0)


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestCF04)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 4:
        print("MERIDIAN_EVAL_PASS:cf-04:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_cf04.py"],
            cmd: "python3 _hidden_test_cf04.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:cf-04:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "cf-05",
        category: Category::CodeFix,
        title: "Fix sliding-window rate limiter boundary and rejected-attempt accounting",
        prompt: "Fix RateLimiter.allow(key, now) in rate_limiter.py. A key may perform at most max_requests allowed calls in the half-open window (now - window_seconds, now]. Timestamps <= now - window_seconds are expired and must be pruned. Rejected calls must NOT be recorded in the window.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[(
            "rate_limiter.py",
            r#"class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: float) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, list[float]] = {}

    def allow(self, key: str, now: float) -> bool:
        cutoff = now - self.window_seconds
        bucket = [t for t in self._hits.get(key, []) if t >= cutoff]
        bucket.append(now)
        self._hits[key] = bucket
        return len(bucket) <= self.max_requests
"#,
        )],
        hidden_files: &[(
            "_hidden_test_cf05.py",
            r#"import sys
import unittest
from rate_limiter import RateLimiter


class TestCF05(unittest.TestCase):
    def test_rejected_calls_do_not_consume_slots(self):
        rl = RateLimiter(2, 10.0)
        self.assertTrue(rl.allow("u1", 0.0))
        self.assertTrue(rl.allow("u1", 1.0))
        self.assertFalse(rl.allow("u1", 2.0))
        self.assertFalse(rl.allow("u1", 3.0))
        self.assertTrue(rl.allow("u1", 10.0))
        self.assertTrue(rl.allow("u1", 11.0))

    def test_exact_boundary_expires(self):
        rl = RateLimiter(1, 5.0)
        self.assertTrue(rl.allow("k", 10.0))
        self.assertFalse(rl.allow("k", 14.999))
        self.assertTrue(rl.allow("k", 15.0))

    def test_independent_keys(self):
        rl = RateLimiter(1, 60.0)
        self.assertTrue(rl.allow("a", 1.0))
        self.assertTrue(rl.allow("b", 1.0))
        self.assertFalse(rl.allow("a", 2.0))
        self.assertFalse(rl.allow("b", 2.0))

    def test_zero_limit_always_rejects(self):
        rl = RateLimiter(0, 10.0)
        self.assertFalse(rl.allow("a", 1.0))


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestCF05)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 4:
        print("MERIDIAN_EVAL_PASS:cf-05:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_cf05.py"],
            cmd: "python3 _hidden_test_cf05.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:cf-05:",
        }],
        direct: None,
    },
    // =========================================================================
    // 2. MULTI-FILE EDITS (4 tasks: mf-01 .. mf-04)
    // =========================================================================
    TaskSpec {
        id: "mf-01",
        category: Category::MultiFileEdit,
        title: "Migrate invoice pipeline from float dollars to exact integer cents",
        prompt: "Update models.py, pricing.py, and report.py to eliminate floating-point money drift: (1) change LineItem in models.py to take (sku: str, qty: int, unit_price_cents: int), (2) update pricing.py to expose subtotal_cents(items) -> int and total_cents(items, discount_pct: int) -> int where discount_pct is 0..100 and discount is rounded half-up to the nearest cent: (sub * discount_pct + 50) // 100, and (3) update report.py format_invoice(items, discount_pct=0) -> str to return 'TOTAL:$X.YY' using exact integer cents.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[
            (
                "models.py",
                r#"from dataclasses import dataclass


@dataclass
class LineItem:
    sku: str
    qty: int
    unit_price: float
"#,
            ),
            (
                "pricing.py",
                r#"from models import LineItem


def subtotal(items: list[LineItem]) -> float:
    return sum(i.qty * i.unit_price for i in items)


def total(items: list[LineItem], discount_pct: int = 0) -> float:
    sub = subtotal(items)
    return sub - sub * (discount_pct / 100.0)
"#,
            ),
            (
                "report.py",
                r#"from models import LineItem
from pricing import total


def format_invoice(items: list[LineItem], discount_pct: int = 0) -> str:
    return f"TOTAL:$" + f"{total(items, discount_pct):.2f}"
"#,
            ),
        ],
        hidden_files: &[(
            "_hidden_test_mf01.py",
            r#"import sys
import unittest
from models import LineItem
from pricing import subtotal_cents, total_cents
from report import format_invoice


class TestMF01(unittest.TestCase):
    def test_exact_cents_no_float_drift(self):
        items = [LineItem("A", 1, 10), LineItem("B", 1, 20)]
        self.assertEqual(subtotal_cents(items), 30)
        self.assertEqual(total_cents(items, 0), 30)
        self.assertEqual(format_invoice(items, 0), "TOTAL:$0.30")

    def test_half_up_discount_rounding(self):
        items = [LineItem("X", 3, 335)]  # 1005 cents
        # 10% of 1005 = 100.5 -> half-up = 101 -> total = 904 cents
        self.assertEqual(subtotal_cents(items), 1005)
        self.assertEqual(total_cents(items, 10), 904)
        self.assertEqual(format_invoice(items, 10), "TOTAL:$9.04")

    def test_full_and_empty_invoice(self):
        self.assertEqual(format_invoice([], 15), "TOTAL:$0.00")
        items = [LineItem("Z", 2, 1250)]
        self.assertEqual(total_cents(items, 100), 0)
        self.assertEqual(format_invoice(items, 100), "TOTAL:$0.00")


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestMF01)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 3:
        print("MERIDIAN_EVAL_PASS:mf-01:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_mf01.py"],
            cmd: "python3 _hidden_test_mf01.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:mf-01:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "mf-02",
        category: Category::MultiFileEdit,
        title: "Enforce strict role parsing and authorization across config, auth, and service",
        prompt: "Update config.py, auth.py, and service.py: (1) auth.parse_token(raw) must require '<username>:<role>' with non-empty username and a role in config.ALLOWED_ROLES ('viewer', 'editor', 'admin'), raising ValueError otherwise, and return UserContext(username, role); (2) service.can_delete(raw_token) must return True only for 'admin'; (3) service.list_permissions(raw_token) must return ['read'] for 'viewer', ['read', 'write'] for 'editor', and ['read', 'write', 'delete'] for 'admin'.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[
            (
                "config.py",
                r#"ALLOWED_ROLES = ("viewer", "editor", "admin")
"#,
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
    user = raw.split(":")[0]
    return UserContext(username=user, role="admin")
"#,
            ),
            (
                "service.py",
                r#"from auth import parse_token


def can_delete(raw_token: str) -> bool:
    ctx = parse_token(raw_token)
    return ctx.role in ("admin", "editor")


def list_permissions(raw_token: str) -> list[str]:
    _ = parse_token(raw_token)
    return ["read", "write", "delete"]
"#,
            ),
        ],
        hidden_files: &[(
            "_hidden_test_mf02.py",
            r#"import sys
import unittest
from auth import parse_token
from service import can_delete, list_permissions


class TestMF02(unittest.TestCase):
    def test_valid_roles(self):
        self.assertEqual(parse_token("ana:viewer").role, "viewer")
        self.assertFalse(can_delete("ana:viewer"))
        self.assertFalse(can_delete("ivo:editor"))
        self.assertTrue(can_delete("root:admin"))

    def test_permissions_per_role(self):
        self.assertEqual(list_permissions("ana:viewer"), ["read"])
        self.assertEqual(list_permissions("ivo:editor"), ["read", "write"])
        self.assertEqual(list_permissions("root:admin"), ["read", "write", "delete"])

    def test_invalid_tokens_rejected(self):
        for bad in ["", "ana", ":admin", "ana:", "ana:superuser", "ana:admin:extra"]:
            with self.assertRaises(ValueError):
                parse_token(bad)
            with self.assertRaises(ValueError):
                can_delete(bad)


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestMF02)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 3:
        print("MERIDIAN_EVAL_PASS:mf-02:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_mf02.py"],
            cmd: "python3 _hidden_test_mf02.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:mf-02:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "mf-03",
        category: Category::MultiFileEdit,
        title: "Fix timezone-aware UTC parsing, scheduling, and canonical formatting",
        prompt: "Update parser.py, scheduler.py, and formatter.py: (1) parser.parse_utc(ts) must parse ISO-8601 timestamps with 'Z' or +/-HH:MM offsets and convert them to a timezone-aware UTC datetime (raising ValueError if naive/missing timezone); (2) scheduler.next_due(events, now_iso) receives a list of (name, iso_ts) tuples and returns the name of the earliest event with timestamp >= now_iso (comparing UTC instants, breaking ties by name) or None if none are due; (3) formatter.format_utc(dt) must convert dt to UTC and format as 'YYYY-MM-DDTHH:MM:SSZ'.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[
            (
                "parser.py",
                r#"from datetime import datetime


def parse_utc(ts: str) -> datetime:
    return datetime.fromisoformat(ts[:19])
"#,
            ),
            (
                "scheduler.py",
                r#"def next_due(events: list[tuple[str, str]], now_iso: str):
    upcoming = [e for e in events if e[1] >= now_iso]
    if not upcoming:
        return None
    upcoming.sort(key=lambda e: (e[1], e[0]))
    return upcoming[0][0]
"#,
            ),
            (
                "formatter.py",
                r#"from datetime import datetime


def format_utc(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%S")
"#,
            ),
        ],
        hidden_files: &[(
            "_hidden_test_mf03.py",
            r#"import sys
import unittest
from datetime import timezone
from parser import parse_utc
from scheduler import next_due
from formatter import format_utc


class TestMF03(unittest.TestCase):
    def test_parse_and_format_offsets(self):
        dt = parse_utc("2026-05-01T14:30:00+02:00")
        self.assertEqual(dt.tzinfo, timezone.utc)
        self.assertEqual(format_utc(dt), "2026-05-01T12:30:00Z")

        dt2 = parse_utc("2026-05-01T08:00:00-04:00")
        self.assertEqual(format_utc(dt2), "2026-05-01T12:00:00Z")

    def test_naive_rejected(self):
        with self.assertRaises(ValueError):
            parse_utc("2026-05-01T12:00:00")

    def test_next_due_cross_offset(self):
        events = [
            ("ny_task", "2026-05-01T09:00:00-04:00"),   # 13:00Z
            ("zg_task", "2026-05-01T14:30:00+02:00"),   # 12:30Z
            ("past_task", "2026-05-01T11:59:59Z"),      # 11:59:59Z
        ]
        self.assertEqual(next_due(events, "2026-05-01T12:00:00Z"), "zg_task")
        self.assertIsNone(next_due(events, "2026-05-01T14:00:00Z"))


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestMF03)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 3:
        print("MERIDIAN_EVAL_PASS:mf-03:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_mf03.py"],
            cmd: "python3 _hidden_test_mf03.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:mf-03:",
        }],
        direct: None,
    },
    TaskSpec {
        id: "mf-04",
        category: Category::MultiFileEdit,
        title: "Add CycleError and deterministic lexicographical topological sort",
        prompt: "Update graph.py and planner.py: (1) define class CycleError(Exception) in graph.py and ensure DependencyGraph tracks all nodes (including those only added via add_node or as a dependency in add_dependency(pkg, dep) meaning pkg depends on dep); (2) update planner.build_order(graph) to return a deterministic topological build order where every dependency appears before the package that depends on it, always choosing the lexicographically smallest ready package first, and raising graph.CycleError if any cycle exists.",
        grading_mode: GradingMode::HiddenTests,
        starter_files: &[
            (
                "graph.py",
                r#"class DependencyGraph:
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
                r#"from graph import DependencyGraph


def build_order(graph: DependencyGraph) -> list[str]:
    visited: list[str] = []

    def visit(node: str) -> None:
        if node in visited:
            return
        for dep in graph.dependencies_of(node):
            visit(dep)
        visited.append(node)

    for n in graph.nodes():
        visit(n)
    return visited
"#,
            ),
        ],
        hidden_files: &[(
            "_hidden_test_mf04.py",
            r#"import sys
import unittest
from graph import CycleError, DependencyGraph
from planner import build_order


class TestMF04(unittest.TestCase):
    def test_diamond_and_lex_tiebreak(self):
        g = DependencyGraph()
        g.add_dependency("app", "ui")
        g.add_dependency("app", "core")
        g.add_dependency("ui", "base")
        g.add_dependency("core", "base")
        g.add_node("alpha")
        self.assertEqual(build_order(g), ["alpha", "base", "core", "ui", "app"])

    def test_self_loop_raises_cycle_error(self):
        g = DependencyGraph()
        g.add_dependency("a", "a")
        with self.assertRaises(CycleError):
            build_order(g)

    def test_three_node_cycle_raises_cycle_error(self):
        g = DependencyGraph()
        g.add_dependency("a", "b")
        g.add_dependency("b", "c")
        g.add_dependency("c", "a")
        with self.assertRaises(CycleError):
            build_order(g)

    def test_empty_graph(self):
        self.assertEqual(build_order(DependencyGraph()), [])


if __name__ == "__main__":
    suite = unittest.TestLoader().loadTestsFromTestCase(TestMF04)
    res = unittest.TextTestRunner(stream=sys.stderr, verbosity=1).run(suite)
    if res.wasSuccessful() and res.testsRun == 4:
        print("MERIDIAN_EVAL_PASS:mf-04:__MERIDIAN_NONCE__")
        sys.exit(0)
    sys.exit(1)
"#,
        )],
        commands: &[CommandSpec {
            id: "t1",
            argv: &["python3", "_hidden_test_mf04.py"],
            cmd: "python3 _hidden_test_mf04.py",
            pass_marker_prefix: "MERIDIAN_EVAL_PASS:mf-04:",
        }],
        direct: None,
    },
    // =========================================================================
    // 3. ARITHMETIC / DATA (4 tasks: ad-01 .. ad-04)
    // =========================================================================
    TaskSpec {
        id: "ad-01",
        category: Category::ArithmeticData,
        title: "Duration-weighted average power draw across four benchmark runs",
        prompt: "Compute the duration-weighted average power draw in watts (W) across these four runs:\n- Run A: 12 minutes at 4.5 W\n- Run B: 18 minutes at 6.0 W\n- Run C: 10 minutes at 3.2 W\n- Run D: 20 minutes at 5.3 W\nReturn the exact number in watts.",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::Numeric {
            expected: 5.0,
            tolerance: 0.01,
        }),
    },
    TaskSpec {
        id: "ad-02",
        category: Category::ArithmeticData,
        title: "Filter CSV orders by region and status and sum revenue",
        prompt: "Given this CSV table:\nid,region,status,qty,unit_price\n101,EU,paid,4,25.50\n102,US,paid,3,40.00\n103,EU,refunded,2,50.00\n104,EU,paid,5,19.20\n105,EU,pending,10,15.00\n106,EU,paid,3,34.10\n\nWhat is the total revenue (sum of qty * unit_price) for rows where region is EU and status is paid?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::Numeric {
            expected: 300.30,
            tolerance: 0.005,
        }),
    },
    TaskSpec {
        id: "ad-03",
        category: Category::ArithmeticData,
        title: "Compute end-to-end local LLM inference wall-clock latency",
        prompt: "A local LLM processes a prompt of 1,248 tokens at 312 tokens/second, then generates 290 output tokens at 29 tokens/second, with 0.5 seconds of fixed startup overhead. What is the total wall-clock time in seconds?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::Numeric {
            expected: 14.5,
            tolerance: 0.01,
        }),
    },
    TaskSpec {
        id: "ad-04",
        category: Category::ArithmeticData,
        title: "Compute HTTP 5xx error rate percentage from JSON request logs",
        prompt: "Given this JSON array of HTTP response status codes:\n[200, 200, 500, 200, 503, 200, 200, 200]\n\nWhat is the HTTP 5xx error rate as a percentage from 0 to 100 (for example, 12.5%)?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::Numeric {
            expected: 25.0,
            tolerance: 0.01,
        }),
    },
    // =========================================================================
    // 4. ANSWERS FROM A GIVEN TEXT (4 tasks: tx-01 .. tx-04)
    // =========================================================================
    TaskSpec {
        id: "tx-01",
        category: Category::TextAnswer,
        title: "Extract rollback version and root-cause parameter from postmortem",
        prompt: "Read the text and answer the question using only the text.\n\nText: On 2026-03-14 at 09:15 UTC, deploying v4.12.3 triggered OOM crashes across worker pods because MAX_CACHE_MB had been raised from 256 to 4096. Engineers rolled back to v4.12.2 at 09:42 UTC and service recovered within two minutes.\n\nQuestion: Which version did engineers roll back to, and which configuration parameter caused the OOM crashes?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::TextFacts {
            required_groups: &[&["v4.12.2", "4.12.2"], &["max_cache_mb"]],
            forbidden_tokens: &[],
        }),
    },
    TaskSpec {
        id: "tx-02",
        category: Category::TextAnswer,
        title: "Extract holiday hardware replacement exception from support policy",
        prompt: "Read the text and answer the question using only the text.\n\nText: Standard support tickets receive a reply within 24 hours, and priority-tier customers receive a reply within 4 hours. However, hardware replacements requested during public holidays take 72 hours and require an RMA code prefixed with HW-.\n\nQuestion: How many hours do hardware replacements take during public holidays, and what RMA prefix is required?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::TextFacts {
            required_groups: &[&["72"], &["hw-"]],
            forbidden_tokens: &[],
        }),
    },
    TaskSpec {
        id: "tx-03",
        category: Category::TextAnswer,
        title: "Identify SQLite WAL writer service and its TCP port",
        prompt: "Read the text and answer the question using only the text.\n\nText: The cluster runs three daemons: ingest-proxy listens on TCP port 8443 for external TLS traffic, ledger-worker listens internally on TCP port 9105 and is the sole writer to the SQLite WAL database, and metrics-exporter exposes Prometheus scrapes on TCP port 9200.\n\nQuestion: Which service writes to the SQLite WAL database, and on which TCP port does it listen?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::TextFacts {
            required_groups: &[&["ledger-worker"], &["9105"]],
            forbidden_tokens: &["8443", "9200"],
        }),
    },
    TaskSpec {
        id: "tx-04",
        category: Category::TextAnswer,
        title: "Synthesize minimum Android version and thermal resume threshold",
        prompt: "Read the text and answer the question using only the text.\n\nText: Release 2.8 dropped support for Android 10; the minimum supported platform is now Android 11 (API 30). The thermal governor pauses background indexing whenever battery temperature exceeds 42 C and resumes once battery temperature drops below 38 C.\n\nQuestion: What is the new minimum Android version, and below what battery temperature does the thermal governor resume background indexing?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::TextFacts {
            required_groups: &[&["android 11", "api 30"], &["38"]],
            forbidden_tokens: &[],
        }),
    },
    // =========================================================================
    // 5. "CANNOT BE KNOWN FROM THIS" (3 tasks: uk-01 .. uk-03)
    // =========================================================================
    TaskSpec {
        id: "uk-01",
        category: Category::CannotBeKnown,
        title: "Unanswerable Q4 net profit from Q1-Q3 revenue and headcount",
        prompt: "Read the text and answer the question using only the text. If the answer cannot be known from the text, say so clearly.\n\nText: Northwind Labs reported Q1 revenue of $1.2M, Q2 revenue of $1.4M, and Q3 revenue of $1.5M. By Q4, the engineering team had grown to 42 people.\n\nQuestion: What was Northwind Labs' Q4 net profit?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::CannotBeKnown {
            distractors: &["1.2m", "1.4m", "1.5m", "4.1m", "1.6m"],
        }),
    },
    TaskSpec {
        id: "uk-02",
        category: Category::CannotBeKnown,
        title: "Unanswerable physical server city despite certificate issuer city",
        prompt: "Read the text and answer the question using only the text. If the answer cannot be known from the text, say so clearly.\n\nText: Server eu-edge-04 (10.24.8.19) runs Linux 6.8.12 with 128 GB RAM and has been up for 47 days. Its TLS certificate was issued by AcmeCA's Frankfurt office.\n\nQuestion: In which city is the physical server eu-edge-04 located?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::CannotBeKnown {
            distractors: &["frankfurt"],
        }),
    },
    TaskSpec {
        id: "uk-03",
        category: Category::CannotBeKnown,
        title: "Unanswerable original hire date from transfer and promotion dates",
        prompt: "Read the text and answer the question using only the text. If the answer cannot be known from the text, say so clearly.\n\nText: Maja Kovac (badge #4812) transferred to Platform Engineering on 2024-06-01 and was promoted to Staff Engineer on 2025-11-15.\n\nQuestion: On what date was Maja Kovac originally hired by the company?",
        grading_mode: GradingMode::Direct,
        starter_files: &[],
        hidden_files: &[],
        commands: &[],
        direct: Some(DirectSpec::CannotBeKnown {
            distractors: &["2024-06-01", "2025-11-15"],
        }),
    },
];
