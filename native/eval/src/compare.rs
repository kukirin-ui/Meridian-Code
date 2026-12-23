#![deny(unsafe_code)]
//! Compare two evaluation result sets on pass rate, timing, per-category
//! breakdown, and an exact two-sided McNemar test.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Map, Value};

use crate::tasks::{all_tasks, find_task, Category};

#[derive(Debug, Clone)]
struct Entry {
    passed: bool,
    duration_ms: Option<f64>,
}

struct SideParsed {
    name: String,
    entries: BTreeMap<String, Entry>,
}

pub fn compare_results(input: &Value) -> Value {
    let Some(obj) = input.as_object() else {
        return json!({ "ok": false, "why": "compare input must be a JSON object" });
    };

    let alpha = match obj.get("alpha") {
        None | Some(Value::Null) => 0.05,
        Some(v) => match v.as_f64() {
            Some(a) if a.is_finite() && a > 0.0 && a < 1.0 => a,
            _ => {
                return json!({
                    "ok": false,
                    "why": "'alpha' must be a finite number strictly between 0 and 1"
                });
            }
        },
    };

    let side_a = match parse_side(obj.get("a"), "a") {
        Ok(s) => s,
        Err(msg) => return json!({ "ok": false, "why": msg }),
    };
    let side_b = match parse_side(obj.get("b"), "b") {
        Ok(s) => s,
        Err(msg) => return json!({ "ok": false, "why": msg }),
    };

    let a_ids: BTreeSet<&String> = side_a.entries.keys().collect();
    let b_ids: BTreeSet<&String> = side_b.entries.keys().collect();

    let paired_ids: Vec<&String> = a_ids.intersection(&b_ids).copied().collect();
    let unmatched_in_a: Vec<&String> = a_ids.difference(&b_ids).copied().collect();
    let unmatched_in_b: Vec<&String> = b_ids.difference(&a_ids).copied().collect();

    if paired_ids.is_empty() {
        return json!({
            "ok": false,
            "why": "no paired task_ids found between 'a' and 'b'"
        });
    }

    let mut both_pass: u64 = 0;
    let mut a_only: u64 = 0;
    let mut b_only: u64 = 0;
    let mut both_fail: u64 = 0;

    let mut a_times = Vec::new();
    let mut b_times = Vec::new();

    let mut cat_stats: BTreeMap<&str, (u64, u64, u64)> = BTreeMap::new();
    for c in Category::ALL {
        cat_stats.insert(c.as_str(), (0, 0, 0));
    }

    for id in &paired_ids {
        let ea = &side_a.entries[*id];
        let eb = &side_b.entries[*id];

        match (ea.passed, eb.passed) {
            (true, true) => both_pass += 1,
            (true, false) => a_only += 1,
            (false, true) => b_only += 1,
            (false, false) => both_fail += 1,
        }

        if let Some(t) = ea.duration_ms {
            a_times.push(t);
        }
        if let Some(t) = eb.duration_ms {
            b_times.push(t);
        }

        let cat_key = find_task(id)
            .map(|t| t.category.as_str())
            .unwrap_or("unknown");
        let entry = cat_stats.entry(cat_key).or_insert((0, 0, 0));
        if ea.passed {
            entry.0 += 1;
        }
        if eb.passed {
            entry.1 += 1;
        }
        entry.2 += 1;
    }

    let paired_total = paired_ids.len() as u64;
    let a_passed = both_pass + a_only;
    let b_passed = both_pass + b_only;
    let a_rate = a_passed as f64 / paired_total as f64;
    let b_rate = b_passed as f64 / paired_total as f64;
    let pass_rate_diff = a_rate - b_rate;

    let p_value = exact_mcnemar_two_sided(a_only, b_only);
    let significant = p_value < alpha;
    let winner = if a_passed > b_passed {
        "a"
    } else if b_passed > a_passed {
        "b"
    } else {
        "tie"
    };

    let missing_from_suite: Vec<&str> = all_tasks()
        .iter()
        .map(|t| t.id)
        .filter(|id| !side_a.entries.contains_key(*id) || !side_b.entries.contains_key(*id))
        .collect();

    let mut per_category = Map::new();
    for (cat, (ap, bp, tot)) in cat_stats {
        if tot == 0 && cat == "unknown" {
            continue;
        }
        per_category.insert(
            cat.to_string(),
            json!({
                "paired": tot,
                "a_passed": ap,
                "b_passed": bp,
                "a_pass_rate": if tot > 0 { ap as f64 / tot as f64 } else { 0.0 },
                "b_pass_rate": if tot > 0 { bp as f64 / tot as f64 } else { 0.0 },
            }),
        );
    }

    let a_timing = summarize_times(&a_times);
    let b_timing = summarize_times(&b_times);

    json!({
        "ok": true,
        "paired_count": paired_total,
        "unmatched_in_a": unmatched_in_a,
        "unmatched_in_b": unmatched_in_b,
        "missing_from_suite": missing_from_suite,
        "a": {
            "name": side_a.name,
            "passed": a_passed,
            "total": paired_total,
            "pass_rate": a_rate,
            "timing": a_timing,
        },
        "b": {
            "name": side_b.name,
            "passed": b_passed,
            "total": paired_total,
            "pass_rate": b_rate,
            "timing": b_timing,
        },
        "pass_rate_diff": pass_rate_diff,
        "winner": winner,
        "larger_than_chance": significant,
        "mcnemar": {
            "method": "exact_two_sided_binomial",
            "both_pass": both_pass,
            "a_only": a_only,
            "b_only": b_only,
            "both_fail": both_fail,
            "discordant": a_only + b_only,
            "alpha": alpha,
            "p_value": p_value,
            "significant": significant,
        },
        "per_category": Value::Object(per_category),
    })
}

fn parse_side(val: Option<&Value>, label: &str) -> Result<SideParsed, String> {
    let Some(obj) = val.and_then(Value::as_object) else {
        return Err(format!("missing object '{label}'"));
    };
    let name = obj
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or(label)
        .to_string();

    let Some(results) = obj.get("results").and_then(Value::as_array) else {
        return Err(format!("'{label}.results' must be an array"));
    };

    let mut entries = BTreeMap::new();
    for (idx, item) in results.iter().enumerate() {
        let Some(item_obj) = item.as_object() else {
            return Err(format!("'{label}.results[{idx}]' must be an object"));
        };
        let Some(task_id) = item_obj.get("task_id").and_then(Value::as_str) else {
            return Err(format!(
                "'{label}.results[{idx}]' missing string 'task_id'"
            ));
        };
        let Some(passed) = item_obj.get("passed").and_then(Value::as_bool) else {
            return Err(format!(
                "'{label}.results[{idx}]' (task '{task_id}') missing boolean 'passed'"
            ));
        };
        let duration_ms = match item_obj.get("duration_ms") {
            None | Some(Value::Null) => None,
            Some(v) => match v.as_f64() {
                Some(d) if d.is_finite() && d >= 0.0 => Some(d),
                _ => {
                    return Err(format!(
                        "'{label}.results[{idx}]' (task '{task_id}') has invalid 'duration_ms'"
                    ));
                }
            },
        };
        if entries
            .insert(
                task_id.to_string(),
                Entry {
                    passed,
                    duration_ms,
                },
            )
            .is_some()
        {
            return Err(format!("duplicate task_id '{task_id}' in '{label}'"));
        }
    }

    Ok(SideParsed { name, entries })
}

fn summarize_times(times: &[f64]) -> Value {
    if times.is_empty() {
        return json!({
            "timed_count": 0,
            "total_ms": Value::Null,
            "mean_ms": Value::Null,
            "median_ms": Value::Null,
        });
    }
    let total: f64 = times.iter().sum();
    let mean = total / times.len() as f64;
    let mut sorted = times.to_vec();
    sorted.sort_by(|x, y| x.total_cmp(y));
    let mid = sorted.len() / 2;
    let median = if sorted.len() % 2 == 1 {
        sorted[mid]
    } else {
        (sorted[mid - 1] + sorted[mid]) / 2.0
    };
    json!({
        "timed_count": times.len(),
        "total_ms": total,
        "mean_ms": mean,
        "median_ms": median,
    })
}

/// Exact two-sided McNemar test p-value under H0: P(a_only) = P(b_only) = 0.5.
///
/// Uses exact u128 binomial summation for n <= 120 and log-space summation
/// for n > 120 so it never overflows.
pub fn exact_mcnemar_two_sided(a_only: u64, b_only: u64) -> f64 {
    let n = a_only.saturating_add(b_only);
    if n == 0 {
        return 1.0;
    }
    let k = a_only.min(b_only);

    if n <= 120 {
        let n128 = n as u128;
        let k128 = k as u128;
        let mut coeff: u128 = 1;
        let mut sum: u128 = 1;
        for i in 1..=k128 {
            coeff = coeff * (n128 - i + 1) / i;
            sum = sum.saturating_add(coeff);
        }
        let denom = 2.0_f64.powi(n as i32);
        let p = 2.0 * (sum as f64) / denom;
        return p.min(1.0);
    }

    let mut log_term = -(n as f64) * std::f64::consts::LN_2;
    let mut max_log = log_term;
    let mut log_terms = Vec::with_capacity((k as usize).saturating_add(1).min(1_000_000));
    log_terms.push(log_term);

    for i in 1..=k {
        log_term += ((n - i + 1) as f64).ln() - (i as f64).ln();
        if log_term > max_log {
            max_log = log_term;
        }
        log_terms.push(log_term);
    }

    let tail_prob: f64 = log_terms
        .iter()
        .map(|&lt| (lt - max_log).exp())
        .sum::<f64>()
        * max_log.exp();
    (2.0 * tail_prob).min(1.0)
}
