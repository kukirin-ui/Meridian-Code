# Test reports

Use `run-and-publish-report.sh` from any branch to run checks and publish their complete output without touching the source branch.

```bash
bash tools/check/run-and-publish-report.sh \
  "git diff --check" \
  "node tools/check/test_stations.js front/gaming" \
  "node tools/check/pageload.js"
```

The runner:
- Records repository, source branch, exact tested HEAD, UTC timestamps, environment versions, commands, full stdout/stderr, real exit codes, aggregate result and Git status.
- Continues after a failed command and still attempts to publish the report.
- Writes a local report to `reports/test-runs/<sanitized-branch>-<UTC timestamp>-<nonce>.txt`.
- Creates a temporary detached worktree at the exact tested SHA, creates `test-reports/<sanitized-branch>-<UTC timestamp>-<nonce>`, and commits only that report file.
- Pushes without force. It never switches the user's source worktree, stages broad paths, or merges the report branch.
- Keeps the local report if authentication, remote access, worktree setup or push fails. It prints the exact reason and returns a nonzero publish status.

Exit codes:
- `0`: all tests passed and report published.
- `1`: at least one test failed, report published.
- `2`: tests passed but report publishing failed.
- `3`: tests failed and report publishing failed.
- `64`: usage or repository precondition error.

For a GitHub origin, the runner prints a direct link to the report file on the report-only branch. Reports are evidence, not production changes; do not merge report branches into `integration-audited`.

## Self-test

Run:

```bash
bash tools/check/test-run-and-publish-report.sh
```

The self-test creates a temporary local bare remote, verifies that a failing command does not prevent later commands or report publication, checks that the report branch contains only the report file and has the tested commit as its parent, and verifies that the source branch and unrelated dirty files remain untouched.
