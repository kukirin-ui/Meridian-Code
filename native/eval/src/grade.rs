#![deny(unsafe_code)]
//! Deterministic task grading (zero model judges, zero code execution).
//!
//! - Direct tasks (arithmetic_data, text_answer, cannot_be_known) are
//!   graded immediately from "answer": "<string>".
//! - Code tasks (code_fix, multi_file_edit) operate in two steps:
//!   1. Without test_results: return "status": "needs_test_run" with
//!      hidden_files and commands for the caller to run.
//!   2. With test_results: deterministically verify every expected command's
//!      exit code, timeout status, and unique pass marker.

use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::tasks::{find_task, DirectSpec, GradingMode, TaskSpec};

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
        let mut hidden_map = Map::new();
        for (path, content) in task.hidden_files {
            hidden_map.insert((*path).to_string(), Value::String((*content).to_string()));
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
            "hidden_files": Value::Object(hidden_map),
            "commands": commands,
            "instructions": "Write hidden_files into the task working directory, execute each command, and pass the results back to grade in 'test_results': [{ id, exit_code, stdout, stderr, timed_out }].",
        });
    };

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
        } else if !stdout.lines().any(|line| line.trim() == spec.pass_marker) {
            (
                false,
                format!(
                    "command '{}' exited 0 but did not emit required pass marker '{}'",
                    spec.id, spec.pass_marker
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
                "hidden test suite passed with verified marker".to_string(),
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

/// Extract numeric literals from text (supporting optional leading '-',
/// thousands commas like 1,234.50, and decimals like 300.30).
pub fn extract_numbers(text: &str) -> Vec<f64> {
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
                    nums.push(v);
                }
            }
        } else {
            i += 1;
        }
    }
    nums
}

fn grade_numeric(answer: &str, expected: f64, tolerance: f64) -> (bool, String) {
    if answer.trim().is_empty() {
        return (false, "empty answer".to_string());
    }

    let nums = extract_numbers(answer);
    if nums.is_empty() {
        return (false, "no numeric value found in answer".to_string());
    }
    if nums.len() > 16 {
        return (
            false,
            format!(
                "answer contains too many numbers ({}) to determine a single result",
                nums.len()
            ),
        );
    }

    let first = nums[0];
    let last = *nums.last().unwrap_or(&first);

    let last_ok = (last - expected).abs() <= tolerance;
    let first_ok = (first - expected).abs() <= tolerance;

    if last_ok || first_ok {
        let matched = if last_ok { last } else { first };
        (
            true,
            format!("matched expected value {expected} within tolerance {tolerance} (got {matched})"),
        )
    } else {
        (
            false,
            format!("expected {expected} (±{tolerance}), got first={first} last={last}"),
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

fn contains_token(haystack: &str, needle: &str) -> bool {
    let hb = haystack.as_bytes();
    let nb = needle.as_bytes();
    if nb.is_empty() || nb.len() > hb.len() {
        return false;
    }
    let starts_alnum = nb[0].is_ascii_alphanumeric();
    let ends_alnum = nb[nb.len() - 1].is_ascii_alphanumeric();

    let mut pos = 0;
    while let Some(rel) = haystack[pos..].find(needle) {
        let idx = pos + rel;
        let end = idx + nb.len();
        let left_ok = !starts_alnum || idx == 0 || !hb[idx - 1].is_ascii_alphanumeric();
        let right_ok = !ends_alnum || end == hb.len() || !hb[end].is_ascii_alphanumeric();
        if left_ok && right_ok {
            return true;
        }
        pos = idx + 1;
    }
    false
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
        if contains_token(&norm, bad) {
            return (false, format!("answer contains contradictory token '{bad}'"));
        }
    }

    let mut missing = Vec::new();
    for group in required_groups {
        let matched = group.iter().any(|syn| contains_token(&norm, syn));
        if !matched {
            missing.push(group.join(" | "));
        }
    }

    if missing.is_empty() {
        (true, "all required facts present".to_string())
    } else {
        (
            false,
            format!("missing required fact(s): {}", missing.join(", ")),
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
    "impossible to determine",
    "impossible to know",
    "not enough information",
    "insufficient information",
    "not provided",
    "not stated",
    "not mentioned",
    "not specified",
    "not given",
    "not included",
    "no information",
    "missing from the text",
    "missing from the provided",
    "unknown from",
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

fn grade_cannot_be_known(answer: &str, distractors: &[&str]) -> (bool, String) {
    let norm = normalize_text(answer);
    if norm.is_empty() {
        return (false, "empty answer".to_string());
    }

    let abstained = ABSTENTION_PHRASES.iter().any(|p| norm.contains(p));
    if !abstained {
        return (
            false,
            "answer did not state that the fact cannot be known from the provided text".to_string(),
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
