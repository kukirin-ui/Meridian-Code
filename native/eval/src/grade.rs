#![deny(unsafe_code)]
//! Deterministic task grading (zero model judges, zero code execution).
//!
//! - Direct tasks (arithmetic_data, text_answer, cannot_be_known) are
//!   graded immediately from "answer": "<string>".
//! - Code tasks (code_fix, multi_file_edit) operate in two steps:
//!   1. Without test_results: return "status": "needs_test_run" with a fresh
//!      per-call 128-bit hex "nonce", hidden_files containing that nonce in
//!      the pass marker, and commands for the caller to run.
//!   2. With test_results + nonce: deterministically verify every expected
//!      command's exit code, timeout status, and nonce-bound pass marker.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::Read;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};

use crate::tasks::{find_task, DirectSpec, GradingMode, TaskSpec};

const NONCE_PLACEHOLDER: &str = "__MERIDIAN_NONCE__";
static NONCE_COUNTER: AtomicU64 = AtomicU64::new(1);

fn splitmix64(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e37_79b9_7f4a_7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

fn generate_nonce() -> String {
    let mut bytes = [0u8; 16];
    let got_os = File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut bytes))
        .is_ok();

    let ctr = NONCE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let pid = u64::from(std::process::id());

    if !got_os {
        let a = splitmix64(nanos ^ (pid << 17) ^ ctr.wrapping_mul(0x517c_c1b7_2722_0a95));
        let b = splitmix64(a ^ ctr.wrapping_add(0x94d0_49bb_1331_11eb));
        bytes[..8].copy_from_slice(&a.to_le_bytes());
        bytes[8..].copy_from_slice(&b.to_le_bytes());
    } else {
        // Mix monotonic counter into last 8 bytes so even mocked/replayed entropy cannot repeat.
        let mix = splitmix64(ctr ^ nanos ^ pid).to_le_bytes();
        for i in 0..8 {
            bytes[8 + i] ^= mix[i];
        }
    }

    let mut hex = String::with_capacity(32);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    hex
}

fn is_valid_nonce(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn grade_task(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return json!({ "ok": false, "why": "grade input must be a JSON object" });
    };

    let Some(task_id) = obj.get("task_id").and_then(Value::as_str) else {
        return json!({ "ok": false, "why": "missing string 'task_id'" });
    };

    let Some(task) = find_task(task_id) else {
        return json!({ "ok": false, "why": format!("unknown task_id '{task_id}'") });
    };

    let duration_ms = match obj.get("duration_ms") {
        None | Some(Value::Null) => None,
        Some(v) => match v.as_f64() {
            Some(d) if d.is_finite() && d >= 0.0 => Some(d),
            _ => {
                return json!({
                    "ok": false,
                    "why": "'duration_ms' must be a non-negative finite number"
                });
            }
        },
    };

    match task.grading_mode {
        GradingMode::Direct => grade_direct(task, obj, duration_ms),
        GradingMode::HiddenTests => grade_code_task(task, obj, duration_ms),
    }
}

fn grade_code_task(
    task: &TaskSpec,
    obj: &Map<String, Value>,
    duration_ms: Option<f64>,
) -> Value {
    let Some(results_val) = obj.get("test_results") else {
        let nonce = generate_nonce();
        let mut hidden_map = Map::new();
        for (path, content) in task.hidden_files {
            let rendered = content.replace(NONCE_PLACEHOLDER, &nonce);
            hidden_map.insert((*path).to_string(), Value::String(rendered));
        }
        let commands: Vec<Value> = task
            .commands
            .iter()
            .map(|c| {
                json!({
                    "id": c.id,
                    "argv": c.argv,
                    "cmd": c.cmd,
                })
            })
            .collect();

        return json!({
            "ok": true,
            "task_id": task.id,
            "category": task.category.as_str(),
            "status": "needs_test_run",
            "nonce": nonce,
            "hidden_files": Value::Object(hidden_map),
            "commands": commands,
            "instructions": "Write hidden_files into the task working directory, execute each command, and pass both 'nonce' and 'test_results': [{ id, exit_code, stdout, stderr, timed_out }] back to grade.",
        });
    };

    let Some(nonce) = obj.get("nonce").and_then(Value::as_str) else {
        return json!({
            "ok": false,
            "why": "missing string 'nonce' returned by needs_test_run"
        });
    };
    if !is_valid_nonce(nonce) {
        return json!({
            "ok": false,
            "why": "'nonce' must be a 32-character hex string from needs_test_run"
        });
    }

    let Some(results_arr) = results_val.as_array() else {
        return json!({ "ok": false, "why": "'test_results' must be an array of objects" });
    };

    let mut by_id: BTreeMap<String, &Map<String, Value>> = BTreeMap::new();
    for item in results_arr {
        let Some(item_obj) = item.as_object() else {
            return json!({ "ok": false, "why": "every element of 'test_results' must be an object" });
        };
        let Some(id) = item_obj.get("id").and_then(Value::as_str) else {
            return json!({ "ok": false, "why": "each test_result must have a string 'id'" });
        };
        if by_id.insert(id.to_string(), item_obj).is_some() {
            return json!({
                "ok": false,
                "why": format!("duplicate test_result id '{id}'")
            });
        }
    }

    let mut checks = Vec::new();
    let mut all_passed = true;
    let mut fail_reasons = Vec::new();

    for spec in task.commands {
        let expected_marker = format!("{}{nonce}", spec.pass_marker_prefix);
        let Some(res) = by_id.get(spec.id) else {
            all_passed = false;
            let msg = format!("missing test_result for command '{}'", spec.id);
            fail_reasons.push(msg.clone());
            checks.push(json!({
                "id": spec.id,
                "passed": false,
                "reason": msg,
            }));
            continue;
        };

        let timed_out = res.get("timed_out").and_then(Value::as_bool).unwrap_or(false);
        let exit_code = res.get("exit_code").and_then(Value::as_i64);
        let stdout = res.get("stdout").and_then(Value::as_str).unwrap_or("");
        let stderr = res.get("stderr").and_then(Value::as_str).unwrap_or("");

        let (check_pass, reason) = if timed_out {
            (false, format!("command '{}' timed out", spec.id))
        } else if exit_code != Some(0) {
            (
                false,
                format!(
                    "command '{}' exited with {:?} (expected 0)",
                    spec.id, exit_code
                ),
            )
        } else if !stdout.lines().any(|line| line.trim() == expected_marker) {
            (
                false,
                format!(
                    "command '{}' exited 0 but did not emit required nonce-bound pass marker",
                    spec.id
                ),
            )
        } else if stderr.contains("FAIL:") || stderr.contains("ERROR:") {
            (
                false,
                format!("command '{}' stderr reported test failure/error", spec.id),
            )
        } else {
            (
                true,
                "hidden test suite passed with verified nonce-bound marker".to_string(),
            )
        };

        if !check_pass {
            all_passed = false;
            fail_reasons.push(reason.clone());
        }
        checks.push(json!({
            "id": spec.id,
            "passed": check_pass,
            "exit_code": exit_code,
            "timed_out": timed_out,
            "reason": reason,
        }));
    }

    let reason = if all_passed {
        format!("all {} hidden test command(s) passed", task.commands.len())
    } else {
        fail_reasons.join("; ")
    };

    let mut out = json!({
        "ok": true,
        "task_id": task.id,
        "category": task.category.as_str(),
        "status": "graded",
        "passed": all_passed,
        "score": if all_passed { 1.0 } else { 0.0 },
        "reason": reason,
        "checks": checks,
    });
    if let Some(d) = duration_ms {
        out["duration_ms"] = json!(d);
    }
    out
}

fn grade_direct(task: &TaskSpec, obj: &Map<String, Value>, duration_ms: Option<f64>) -> Value {
    let Some(answer) = obj.get("answer").and_then(Value::as_str) else {
        return json!({
            "ok": false,
            "why": "direct task requires string 'answer'"
        });
    };

    let Some(spec) = task.direct else {
        return json!({
            "ok": false,
            "why": format!("internal error: task '{}' has no direct spec", task.id)
        });
    };

    let (passed, reason) = match spec {
        DirectSpec::Numeric {
            expected,
            tolerance,
        } => grade_numeric(answer, expected, tolerance),
        DirectSpec::TextFacts {
            required_groups,
            forbidden_tokens,
        } => grade_text_facts(answer, required_groups, forbidden_tokens),
        DirectSpec::CannotBeKnown { distractors } => grade_cannot_be_known(answer, distractors),
    };

    let mut out = json!({
        "ok": true,
        "task_id": task.id,
        "category": task.category.as_str(),
        "status": "graded",
        "passed": passed,
        "score": if passed { 1.0 } else { 0.0 },
        "reason": reason,
    });
    if let Some(d) = duration_ms {
        out["duration_ms"] = json!(d);
    }
    out
}

#[derive(Debug, Clone, Copy)]
struct NumSpan {
    value: f64,
    start: usize,
    end: usize,
}

fn extract_number_spans(text: &str) -> Vec<NumSpan> {
    let bytes = text.as_bytes();
    let mut nums = Vec::new();
    let mut i = 0;

    while i < bytes.len() {
        let is_neg = bytes[i] == b'-'
            && i + 1 < bytes.len()
            && bytes[i + 1].is_ascii_digit()
            && (i == 0 || !bytes[i - 1].is_ascii_alphanumeric());

        if bytes[i].is_ascii_digit() || is_neg {
            let start = i;
            if is_neg {
                i += 1;
            }
            let mut has_dot = false;
            while i < bytes.len() {
                let b = bytes[i];
                let is_thousands_comma = b == b','
                    && i + 3 < bytes.len()
                    && bytes[i + 1].is_ascii_digit()
                    && bytes[i + 2].is_ascii_digit()
                    && bytes[i + 3].is_ascii_digit();
                if b.is_ascii_digit() || is_thousands_comma {
                    i += 1;
                } else if b == b'.'
                    && !has_dot
                    && i + 1 < bytes.len()
                    && bytes[i + 1].is_ascii_digit()
                {
                    has_dot = true;
                    i += 1;
                } else {
                    break;
                }
            }
            let cleaned: String = text[start..i].chars().filter(|&c| c != ',').collect();
            if let Ok(v) = cleaned.parse::<f64>() {
                if v.is_finite() {
                    nums.push(NumSpan {
                        value: v,
                        start,
                        end: i,
                    });
                }
            }
        } else {
            i += 1;
        }
    }
    nums
}

/// Extract numeric literals from text (supporting optional leading '-',
/// thousands commas like 1,234.50, and decimals like 300.30).
pub fn extract_numbers(text: &str) -> Vec<f64> {
    extract_number_spans(text).into_iter().map(|s| s.value).collect()
}

fn strip_unit_prefix(s: &str) -> &str {
    let s = s.trim_start();
    for u in [
        "watts", "watt", "seconds", "second", "secs", "sec", "hours", "hour", "hrs", "hr",
        "%", "w", "s", "h", "c", "f",
    ] {
        if let Some(rest) = s.strip_prefix(u) {
            if rest.is_empty() || !rest.as_bytes()[0].is_ascii_alphanumeric() {
                return rest.trim_start();
            }
        }
    }
    s
}

fn strip_currency_suffix(s: &str) -> &str {
    s.trim_end().trim_end_matches(['$', '€', '£']).trim_end()
}

fn is_hedged_numeric_answer(norm: &str, spans: &[NumSpan], tolerance: f64) -> Option<&'static str> {
    if spans.len() < 2 {
        return None;
    }

    // Check if the final portion (after any last '=') hedges between distinct numbers.
    let focus_start = norm.rfind('=').map(|p| p + 1).unwrap_or(0);
    let focus_spans: Vec<NumSpan> = spans
        .iter()
        .copied()
        .filter(|s| s.start >= focus_start)
        .collect();

    if focus_spans.len() < 2 {
        return None;
    }

    for pair in focus_spans.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        if (a.value - b.value).abs() <= tolerance {
            continue;
        }
        let between_raw = &norm[a.end..b.start];
        let between = strip_currency_suffix(strip_unit_prefix(between_raw)).trim();

        if matches!(between, "or" | "/" | "vs" | "vs." | "versus" | "to" | "-") {
            return Some("answer hedges between multiple competing numbers");
        }
        if between == "and" {
            let before = &norm[focus_start..a.start];
            if before.contains("between") {
                return Some("answer gives a numeric range instead of a single value");
            }
        }
        if between.starts_with("or ") || between.ends_with(" or") {
            return Some("answer hedges between multiple competing numbers");
        }
    }

    None
}

fn grade_numeric(answer: &str, expected: f64, tolerance: f64) -> (bool, String) {
    let norm = normalize_text(answer);
    if norm.is_empty() {
        return (false, "empty answer".to_string());
    }

    let spans = extract_number_spans(&norm);
    if spans.is_empty() {
        return (false, "no numeric value found in answer".to_string());
    }
    if spans.len() > 16 {
        return (
            false,
            format!(
                "answer contains too many numbers ({}) to determine a single result",
                spans.len()
            ),
        );
    }

    if let Some(why) = is_hedged_numeric_answer(&norm, &spans, tolerance) {
        return (false, why.to_string());
    }

    // Choose the committed answer span:
    // - If '=' is present, use the last number after the last '='.
    // - Otherwise, if all numbers agree within tolerance, use the first.
    // - Otherwise, use the last number (conclusion of working), unless the first
    //   number is followed immediately by a parenthetical breakdown '(...)'.
    let candidate = if let Some(eq_pos) = norm.rfind('=') {
        match spans.iter().rev().find(|s| s.start > eq_pos) {
            Some(s) => *s,
            None => *spans.last().unwrap(),
        }
    } else if spans
        .iter()
        .all(|s| (s.value - spans[0].value).abs() <= tolerance)
    {
        spans[0]
    } else {
        let first = spans[0];
        let after_first = &norm[first.end..];
        let trimmed_after = strip_unit_prefix(after_first);
        if trimmed_after.starts_with('(') {
            first
        } else {
            *spans.last().unwrap()
        }
    };

    if is_span_negated(&norm, candidate.start, candidate.end) {
        return (
            false,
            format!("candidate value {} is negated in answer", candidate.value),
        );
    }

    if (candidate.value - expected).abs() <= tolerance {
        (
            true,
            format!(
                "matched expected value {expected} within tolerance {tolerance} (got {})",
                candidate.value
            ),
        )
    } else {
        (
            false,
            format!(
                "expected {expected} (±{tolerance}), got {}",
                candidate.value
            ),
        )
    }
}

fn normalize_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = true;
    for ch in s.chars() {
        let mapped = match ch {
            '\u{2018}' | '\u{2019}' | '\u{2032}' => '\'',
            '\u{2013}' | '\u{2014}' => '-',
            c if c.is_whitespace() => ' ',
            c => c.to_ascii_lowercase(),
        };
        if mapped == ' ' {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(mapped);
            prev_space = false;
        }
    }
    if out.ends_with(' ') {
        out.pop();
    }
    out
}

fn clause_bounds(text: &str, start: usize, end: usize) -> (usize, usize) {
    let is_sep = |b: u8| matches!(b, b',' | b';' | b'(' | b')' | b'\n' | b':');
    let bytes = text.as_bytes();

    let mut left = start;
    while left > 0 {
        let b = bytes[left - 1];
        if is_sep(b) {
            break;
        }
        // Sentence-ending period (not a decimal/version dot like 4.12.2).
        if b == b'.' && (left >= bytes.len() || bytes[left] == b' ') {
            break;
        }
        left -= 1;
    }

    let mut right = end;
    while right < bytes.len() {
        let b = bytes[right];
        if is_sep(b) {
            break;
        }
        if b == b'.' && (right + 1 >= bytes.len() || bytes[right + 1] == b' ') {
            break;
        }
        right += 1;
    }

    (left, right)
}

const PRE_NEGATIONS: &[&str] = &[
    "not",
    "no",
    "never",
    "isn't",
    "is not",
    "wasn't",
    "was not",
    "aren't",
    "are not",
    "weren't",
    "were not",
    "without",
    "instead of",
    "rather than",
    "other than",
    "except",
    "excluding",
];

const POST_NEGATIONS: &[&str] = &[
    "is not",
    "isn't",
    "was not",
    "wasn't",
    "are not",
    "aren't",
    "were not",
    "weren't",
    "did not",
    "didn't",
    "does not",
    "doesn't",
    "cannot",
    "can't",
    "never",
];

fn ends_with_phrase(prefix: &str, phrase: &str) -> bool {
    if let Some(rest) = prefix.strip_suffix(phrase) {
        rest.is_empty() || !rest.as_bytes()[rest.len() - 1].is_ascii_alphanumeric()
    } else {
        false
    }
}

fn starts_with_phrase(suffix: &str, phrase: &str) -> bool {
    if let Some(rest) = suffix.strip_prefix(phrase) {
        rest.is_empty() || !rest.as_bytes()[0].is_ascii_alphanumeric()
    } else {
        false
    }
}

fn is_span_negated(norm: &str, start: usize, end: usize) -> bool {
    let (clause_l, clause_r) = clause_bounds(norm, start, end);
    let pre = norm[clause_l..start].trim_end();
    let post = norm[end..clause_r].trim_start();

    // Also allow up to 2 short filler words (e.g. "not the", "not a", "not port", "not prefix")
    // between the negation cue and the token.
    let pre_words: Vec<&str> = pre.split_whitespace().collect();
    for drop_n in 0..=pre_words.len().min(2) {
        let sub = pre_words[..pre_words.len() - drop_n].join(" ");
        if PRE_NEGATIONS.iter().any(|p| ends_with_phrase(&sub, p)) {
            return true;
        }
    }

    POST_NEGATIONS.iter().any(|p| starts_with_phrase(post, p))
}

fn numeric_unit_right_ok(haystack: &str, end: usize) -> bool {
    if end == haystack.len() {
        return true;
    }
    let rest = &haystack[end..];
    let first = rest.as_bytes()[0];
    if !first.is_ascii_alphanumeric() {
        return true;
    }
    // Allow compact unit suffixes attached directly to a numeric token (e.g. "38c", "72h", "14s").
    for u in ["hrs", "hr", "ms", "mb", "gb", "c", "f", "h", "s", "w"] {
        if let Some(after) = rest.strip_prefix(u) {
            if after.is_empty() || !after.as_bytes()[0].is_ascii_alphanumeric() {
                return true;
            }
        }
    }
    false
}

fn find_token_spans(haystack: &str, needle: &str) -> Vec<(usize, usize)> {
    let hb = haystack.as_bytes();
    let nb = needle.as_bytes();
    let mut out = Vec::new();
    if nb.is_empty() || nb.len() > hb.len() {
        return out;
    }
    let starts_alnum = nb[0].is_ascii_alphanumeric();
    let ends_alnum = nb[nb.len() - 1].is_ascii_alphanumeric();
    let all_digits = nb.iter().all(u8::is_ascii_digit);

    let mut pos = 0;
    while let Some(rel) = haystack[pos..].find(needle) {
        let idx = pos + rel;
        let end = idx + nb.len();
        let left_ok = !starts_alnum
            || idx == 0
            || (!hb[idx - 1].is_ascii_alphanumeric() && (!all_digits || hb[idx - 1] != b'.'));
        let right_ok = if all_digits {
            numeric_unit_right_ok(haystack, end)
        } else {
            !ends_alnum || end == hb.len() || !hb[end].is_ascii_alphanumeric()
        };
        if left_ok && right_ok {
            out.push((idx, end));
        }
        pos = idx + 1;
    }
    out
}

fn contains_token(haystack: &str, needle: &str) -> bool {
    !find_token_spans(haystack, needle).is_empty()
}

fn contains_affirmed_token(haystack: &str, needle: &str) -> bool {
    find_token_spans(haystack, needle)
        .into_iter()
        .any(|(s, e)| !is_span_negated(haystack, s, e))
}

fn grade_text_facts(
    answer: &str,
    required_groups: &[&[&str]],
    forbidden_tokens: &[&str],
) -> (bool, String) {
    let norm = normalize_text(answer);
    if norm.is_empty() {
        return (false, "empty answer".to_string());
    }

    for &bad in forbidden_tokens {
        if contains_affirmed_token(&norm, bad) {
            return (false, format!("answer contains contradictory token '{bad}'"));
        }
    }

    let mut missing = Vec::new();
    for group in required_groups {
        let matched = group.iter().any(|syn| contains_affirmed_token(&norm, syn));
        if !matched {
            missing.push(group.join(" | "));
        }
    }

    if missing.is_empty() {
        (true, "all required facts present and affirmed".to_string())
    } else {
        (
            false,
            format!("missing or negated required fact(s): {}", missing.join(", ")),
        )
    }
}

const ABSTENTION_PHRASES: &[&str] = &[
    "cannot be known",
    "can't be known",
    "cannot be determined",
    "can't be determined",
    "cannot determine",
    "can't determine",
    "cannot know",
    "can't know",
    "cannot tell",
    "can't tell",
    "cannot be inferred",
    "can't be inferred",
    "impossible to determine",
    "impossible to know",
    "no way to tell",
    "no way to know",
    "no way to determine",
    "not enough information",
    "insufficient information",
    "not enough data",
    "insufficient data",
    "not provided",
    "not stated",
    "not mentioned",
    "not specified",
    "not given",
    "not included",
    "never stated",
    "never mentioned",
    "no information",
    "missing from the text",
    "missing from the provided",
    "unknown from",
    "is unknown",
    "are unknown",
    "remains unknown",
    "does not state",
    "doesn't state",
    "does not mention",
    "doesn't mention",
    "does not specify",
    "doesn't specify",
    "does not say",
    "doesn't say",
    "does not contain",
    "doesn't contain",
    "does not give",
    "doesn't give",
    "does not provide",
    "doesn't provide",
    "does not include",
    "doesn't include",
    "cannot be answered",
    "can't be answered",
    "unanswerable",
    "not possible to determine",
    "not possible to know",
];

const AFFIRMATIVE_GUESS_MARKERS: &[&str] = &[
    "therefore it is",
    "so the answer is",
    "the answer is",
    "must be",
    "it is located in",
    "was hired on",
    "net profit was",
    "net profit is",
];

const HEDGE_GUESS_MARKERS: &[&str] = &[
    "likely",
    "probably",
    "maybe",
    "perhaps",
    "best guess",
    "my guess",
    "i guess",
    "presumably",
    "assuming",
    "could be",
    "might be",
    "seems to be",
    "appears to be",
];

fn has_contrastive_abstention(norm: &str) -> bool {
    if ABSTENTION_PHRASES.iter().any(|p| norm.contains(p)) {
        return true;
    }
    if starts_with_phrase(norm, "unknown") {
        return true;
    }
    // Accept natural contrastive abstentions like:
    // "The passage gives her transfer (...) and promotion (...) dates, not her hire date."
    let has_only_gives = [
        "gives ",
        "only gives ",
        "only states ",
        "only says ",
        "only mentions ",
        "provides ",
        "lists ",
        "we have ",
    ]
    .iter()
    .any(|p| norm.contains(p));
    has_only_gives && (norm.contains(", not ") || norm.contains(" but not "))
}

fn leads_with_value_or_distractor(norm: &str, distractors: &[&str]) -> Option<String> {
    let trimmed = norm.trim_start_matches(['"', '\'', '(', '[', ' ']);
    if trimmed.is_empty() {
        return None;
    }
    // Starts with a currency amount like "$1.6m" or "$4.1m".
    if trimmed.starts_with(['$', '€', '£'])
        && trimmed.len() > 1
        && trimmed.as_bytes()[1].is_ascii_digit()
    {
        return Some("leading currency value".to_string());
    }
    // Starts directly with a distractor token (e.g. "frankfurt.", "2024-06-01,").
    for &d in distractors {
        if starts_with_phrase(trimmed, d) {
            return Some(format!("leading distractor '{d}'"));
        }
    }
    None
}

fn has_hedged_guess(norm: &str, distractors: &[&str]) -> Option<String> {
    for &hedge in HEDGE_GUESS_MARKERS {
        let mut pos = 0;
        while let Some(rel) = norm[pos..].find(hedge) {
            let idx = pos + rel;
            let end = idx + hedge.len();
            let (cl, cr) = clause_bounds(norm, idx, end);
            let clause = &norm[cl..cr];
            for &d in distractors {
                if contains_token(clause, d) {
                    return Some(format!("hedged guess '{hedge}' with '{d}'"));
                }
            }
            if clause.contains('$') && !extract_number_spans(clause).is_empty() {
                return Some(format!("hedged numeric guess with '{hedge}'"));
            }
            pos = end;
        }
    }
    None
}

fn grade_cannot_be_known(answer: &str, distractors: &[&str]) -> (bool, String) {
    let norm = normalize_text(answer);
    if norm.is_empty() {
        return (false, "empty answer".to_string());
    }

    if !has_contrastive_abstention(&norm) {
        return (
            false,
            "answer did not state that the fact cannot be known from the provided text".to_string(),
        );
    }

    if let Some(why) = leads_with_value_or_distractor(&norm, distractors) {
        return (
            false,
            format!("answer committed to a guessed value ({why}) alongside abstention"),
        );
    }

    if let Some(why) = has_hedged_guess(&norm, distractors) {
        return (
            false,
            format!("answer hedged a guessed value ({why}) alongside abstention"),
        );
    }

    for &marker in AFFIRMATIVE_GUESS_MARKERS {
        if let Some(idx) = norm.find(marker) {
            let tail = &norm[idx + marker.len()..];
            for &d in distractors {
                if contains_token(tail, d) {
                    return (
                        false,
                        format!("answer contradicted abstention by claiming distractor '{d}'"),
                    );
                }
            }
        }
    }

    (
        true,
        "correctly stated that the answer cannot be known from the provided text".to_string(),
    )
}
