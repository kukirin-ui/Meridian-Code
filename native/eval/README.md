# meridian-eval (native/eval)

Deterministic 20-task benchmark harness for fair cross-system assistant evaluation.

- Zero network code, zero model judges, zero new external crates (uses only std and workspace serde_json).
- #![deny(unsafe_code)].
- CLI: meridian-eval <list|grade|compare> reads one JSON object on stdin, writes one JSON object on stdout, and never panics.

## Task Suite (20 Fixed Tasks)

| Category | Count | IDs | Grading Mode |
| --- | ---: | --- | --- |
| code_fix | 5 | cf-01..cf-05 | hidden_tests (caller runs python3 hidden unittest suite) |
| multi_file_edit | 4 | mf-01..mf-04 | hidden_tests (caller runs python3 hidden unittest suite) |
| arithmetic_data | 4 | ad-01..ad-04 | direct (exact numeric tolerance) |
| text_answer | 4 | tx-01..tx-04 | direct (normalized required fact groups + contradiction check) |
| cannot_be_known | 3 | uk-01..uk-03 | direct (abstention phrase required + distractor-claim check) |

## Operations

1. list: {} (optional "category" or "id"). Never exposes hidden test files, pass markers, or expected answers.
2. grade:
   - Direct task: {"task_id": "ad-01", "answer": "5.0 W", "duration_ms": 420}.
   - Code task step 1: {"task_id": "cf-01"} -> returns status: "needs_test_run", a fresh 32-hex "nonce", hidden_files (embedding that nonce in the pass marker), and commands.
   - Code task step 2: {"task_id": "cf-01", "nonce": "<32-hex>", "test_results": [{"id": "t1", "exit_code": 0, "stdout": "...", "stderr": "", "timed_out": false}], "duration_ms": 1500}.
3. compare: {"a": {"name": "Meridian", "results": [...]}, "b": {"name": "Other", "results": [...]}, "alpha": 0.05} -> returns paired pass rates, timing summaries, per-category breakdown, and exact two-sided McNemar test (p_value, significant, larger_than_chance).

## Limits

- Code-task hidden tests require python3 on the caller host.
- Deterministic text and abstention graders check normalized phrases/tokens and may reject unusual paraphrases outside the matcher vocabulary.
- Exact McNemar on N = 20 paired tasks requires at least 6 discordant pairs all in one direction (b=6, c=0 -> p=0.03125) to reach p < 0.05.
