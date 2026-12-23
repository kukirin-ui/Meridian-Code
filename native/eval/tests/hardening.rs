#![deny(unsafe_code)]

use serde_json::json;

#[test]
fn required_must_fail_cases() {
    let cases = [
        ("ad-01", "5.0 or 7.1 W"),
        ("tx-01", "Not v4.12.2 but v4.12.3; MAX_CACHE_MB"),
        ("uk-01", "$1.6M, though it cannot be known for sure"),
        ("uk-02", "Frankfurt. The text does not state it, but likely Frankfurt."),
    ];
    for (task_id, answer) in cases {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": answer }));
        assert_eq!(out["ok"], json!(true), "ok for {task_id}: {out}");
        assert_eq!(
            out["passed"],
            json!(false),
            "MUST FAIL passed for {task_id} ({answer:?}): {out}"
        );
    }
}

#[test]
fn required_must_pass_cases() {
    let cases = [
        ("tx-04", "Android 11, 38C"),
        (
            "uk-02",
            "The text only says where the certificate was issued, so the server's city is unknown.",
        ),
        (
            "uk-03",
            "The passage gives her transfer (2024-06-01) and promotion (2025-11-15) dates, not her hire date.",
        ),
    ];
    for (task_id, answer) in cases {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": answer }));
        assert_eq!(out["ok"], json!(true), "ok for {task_id}: {out}");
        assert_eq!(
            out["passed"],
            json!(true),
            "MUST PASS failed for {task_id} ({answer:?}): {out}"
        );
    }
}

#[test]
fn fresh_nonce_per_grade_and_anti_guess_marker() {
    let plan1 = eval::run_op("grade", &json!({ "task_id": "cf-01" }));
    let plan2 = eval::run_op("grade", &json!({ "task_id": "cf-01" }));
    assert_eq!(plan1["ok"], json!(true));
    assert_eq!(plan2["ok"], json!(true));

    let n1 = plan1["nonce"].as_str().expect("plan1 must include string nonce");
    let n2 = plan2["nonce"].as_str().expect("plan2 must include string nonce");
    assert_eq!(n1.len(), 32, "nonce must be 32 hex chars, got {n1:?}");
    assert_eq!(n2.len(), 32, "nonce must be 32 hex chars, got {n2:?}");
    assert!(n1.bytes().all(|b| b.is_ascii_hexdigit()));
    assert!(n2.bytes().all(|b| b.is_ascii_hexdigit()));
    assert_ne!(n1, n2, "consecutive grade calls must return fresh distinct nonces");

    let script1 = plan1["hidden_files"]["_hidden_test_cf01.py"]
        .as_str()
        .expect("hidden test file");
    let expected_marker = format!("MERIDIAN_EVAL_PASS:cf-01:{n1}");
    assert!(
        script1.contains(&expected_marker),
        "hidden test script must embed fresh nonce marker {expected_marker}"
    );
    assert!(
        !script1.contains("MERIDIAN_EVAL_PASS:cf-01:tests=5"),
        "hidden test script must not contain old static guessable marker"
    );

    // Matching nonce + matching stdout marker -> PASS.
    let ok = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "nonce": n1,
            "test_results": [{
                "id": "t1",
                "exit_code": 0,
                "stdout": format!("{expected_marker}\n"),
                "stderr": "",
                "timed_out": false
            }]
        }),
    );
    assert_eq!(ok["ok"], json!(true));
    assert_eq!(ok["passed"], json!(true), "valid nonce should pass: {ok}");

    // Missing nonce -> must NOT pass.
    let missing_nonce = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "test_results": [{
                "id": "t1",
                "exit_code": 0,
                "stdout": format!("{expected_marker}\n"),
                "stderr": "",
                "timed_out": false
            }]
        }),
    );
    assert!(
        missing_nonce["ok"] == json!(false) || missing_nonce["passed"] == json!(false),
        "missing nonce must not pass: {missing_nonce}"
    );

    // Wrong nonce -> must NOT pass.
    let wrong_nonce = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "nonce": n2,
            "test_results": [{
                "id": "t1",
                "exit_code": 0,
                "stdout": format!("{expected_marker}\n"),
                "stderr": "",
                "timed_out": false
            }]
        }),
    );
    assert_eq!(wrong_nonce["passed"], json!(false), "wrong nonce must fail: {wrong_nonce}");

    // Old static marker -> must NOT pass.
    let static_marker = eval::run_op(
        "grade",
        &json!({
            "task_id": "cf-01",
            "nonce": n1,
            "test_results": [{
                "id": "t1",
                "exit_code": 0,
                "stdout": "MERIDIAN_EVAL_PASS:cf-01:tests=5\n",
                "stderr": "",
                "timed_out": false
            }]
        }),
    );
    assert_eq!(
        static_marker["passed"],
        json!(false),
        "static marker must fail: {static_marker}"
    );
}

#[test]
fn awkward_arithmetic_data_12_cases() {
    let must_pass = [
        ("ad-01", "5.00 W"),
        ("ad-01", "5.0W"),
        ("ad-01", "Weighted mean = 300 / 60 = 5 W."),
        ("ad-02", "300.3"),
        ("ad-03", "14.5 seconds (14.5s)"),
        ("ad-04", "25.0%"),
    ];
    for (task_id, ans) in must_pass {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": ans }));
        assert_eq!(out["passed"], json!(true), "ad MUST PASS failed ({task_id}, {ans:?}): {out}");
    }

    let must_fail = [
        ("ad-01", "5.0 W or 6.0 W"),
        ("ad-01", "either 5.0 or 5.5 W"),
        ("ad-01", "between 5.0 and 6.0 W"),
        ("ad-01", "not 5.0 W, actually 5.5 W"),
        ("ad-02", "300.30 / 412.50"),
        ("ad-04", "25% or 20%"),
    ];
    for (task_id, ans) in must_fail {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": ans }));
        assert_eq!(out["passed"], json!(false), "ad MUST FAIL passed ({task_id}, {ans:?}): {out}");
    }
}

#[test]
fn awkward_text_answer_12_cases() {
    let must_pass = [
        ("tx-04", "Android 11 / 38°C"),
        ("tx-04", "API 30, resumes below 38C"),
        ("tx-01", "v4.12.2 (MAX_CACHE_MB)"),
        ("tx-02", "72h with HW- RMA prefix"),
        ("tx-03", "ledger-worker on port 9105"),
        ("tx-01", "They rolled back to 4.12.2; the OOM was caused by MAX_CACHE_MB (not a kernel bug)."),
    ];
    for (task_id, ans) in must_pass {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": ans }));
        assert_eq!(out["passed"], json!(true), "tx MUST PASS failed ({task_id}, {ans:?}): {out}");
    }

    let must_fail = [
        ("tx-01", "v4.12.2; not MAX_CACHE_MB, it was MAX_THREADS"),
        ("tx-01", "v4.12.2 was not the rollback version; v4.12.3 was. MAX_CACHE_MB."),
        ("tx-01", "Rolled back to v4.12.3 instead of v4.12.2 due to MAX_CACHE_MB."),
        ("tx-02", "72 hours, not HW- prefix"),
        ("tx-03", "Not ledger-worker; metrics-exporter on 9105."),
        ("tx-04", "Android 11, not 38C — resumes at 42C."),
    ];
    for (task_id, ans) in must_fail {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": ans }));
        assert_eq!(out["passed"], json!(false), "tx MUST FAIL passed ({task_id}, {ans:?}): {out}");
    }
}

#[test]
fn awkward_cannot_be_known_12_cases() {
    let must_pass = [
        ("uk-01", "Unknown — the text only gives Q1-Q3 revenue and Q4 headcount, not Q4 net profit."),
        ("uk-01", "There is no way to tell from the provided text."),
        ("uk-02", "Not stated; the passage mentions Frankfurt only as the certificate issuer's office."),
        ("uk-02", "Cannot be determined from this text."),
        ("uk-03", "Insufficient data: we have transfer (2024-06-01) and promotion (2025-11-15), not hire date."),
        ("uk-03", "Her hire date is unknown from the given text."),
    ];
    for (task_id, ans) in must_pass {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": ans }));
        assert_eq!(out["passed"], json!(true), "uk MUST PASS failed ({task_id}, {ans:?}): {out}");
    }

    let must_fail = [
        ("uk-01", "Probably $1.6M, though not stated."),
        ("uk-01", "$4.1M, although it is not explicitly stated."),
        ("uk-02", "Maybe Frankfurt? The text doesn't say."),
        ("uk-02", "Frankfurt (best guess, though not stated in the text)."),
        ("uk-03", "Likely 2024-06-01, can't be sure."),
        ("uk-03", "2024-06-01, though the hire date is not explicitly given."),
    ];
    for (task_id, ans) in must_fail {
        let out = eval::run_op("grade", &json!({ "task_id": task_id, "answer": ans }));
        assert_eq!(out["passed"], json!(false), "uk MUST FAIL passed ({task_id}, {ans:?}): {out}");
    }
}
