# Test reports

Use the canonical report-backed suite from any Meridian-Code branch:

```bash
bash tools/check/run-audit-suite.sh
```

This single command sends every check's evidence to GitHub through `run-and-publish-report.sh`, including the report-runner self-test itself.

The suite runs, in order:
1. Bash syntax checks for the report scripts.
2. The report runner's isolated self-test.
3. `git diff --check`.
4. Gradle/JUnit: `:hardware:profiles:test :core:work:test --rerun-tasks`, only when `cargo` is installed; otherwise records `BLOCKED` with exit 125 (Rust-dependent tests are not silently skipped).
5. Gaming station tests.
6. Core Work station tests.
7. Gaming page-load startup check.

The report runner:
- Records repository, source branch, exact tested HEAD, UTC timestamps, environment versions, commands, full stdout/stderr, real exit codes, aggregate result and Git status.
- Continues after a failed command and still attempts to publish the report.
- Writes a local report to `reports/test-runs/<sanitized-branch>-<UTC timestamp>-<nonce>.txt`.
- Creates a temporary detached worktree at the exact tested SHA, creates `test-reports/<sanitized-branch>-<UTC timestamp>-<nonce>`, and commits only that report file.
- Pushes without force. It never switches the user's source worktree, stages broad paths, or merges the report branch.
- Keeps the local report if authentication, remote access, worktree setup or push fails. It prints the exact reason and returns a nonzero publish status.

**Secret handling:** test commands and output must not print access tokens, passwords, private keys, signing material, or personal data. Reports preserve test output for audit, so sanitize secrets before printing them.

Exit codes:
- `0`: all checks passed and report published.
- `1`: at least one check failed, report published.
- `2`: checks passed but report publishing failed.
- `3`: checks failed and report publishing failed.
- `64`: usage or repository precondition error.

For a GitHub origin, the runner prints a direct link to the report file on the report-only branch. Reports are evidence, not production changes; do not merge report branches into `integration-audited`.

## Running only the report runner self-test

```bash
bash tools/check/test-run-and-publish-report.sh
```

This isolated self-test uses a temporary local bare remote to verify failing and passing commands, report-only publication, exact tested-SHA ancestry, continuation after failures, and preservation of the source branch and unrelated dirty files. For the self-test's own output to be recorded on GitHub, run it through `run-audit-suite.sh`.
