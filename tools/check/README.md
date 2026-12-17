# Test reports and audit master command

From Termux, run the single master entry point:

```bash
cd ~/Meridian-Code && bash tools/check/run-audit-master.sh
```

The master command:
1. Fetches origin, preserves `reports/`, refuses unexpected local edits, switches away from stale historical branches, and fast-forwards only when safe. If local and remote engineering history has diverged, it stops without resetting or overwriting anything.
2. Enters the existing Debian 13 ARM64 proot environment using the established shared home and Termux-prefix binds.
3. Reuses the existing Rust/Cargo installation at `~/meridian-kit/cargo` and Rustup at `~/meridian-kit/rustup`; it resolves Java 17 from Debian's active `java` executable (not the Termux host JVM) and does not reinstall toolchains.
4. Verifies Rust, Cargo, cargo-ndk, Java and Gradle versions.
5. Runs the report-backed suite and publishes every check's output and exit code to a dedicated `test-reports/*` branch.

The expanded Core completion suite runs:
1. Bash syntax checks for the report scripts and master entry point.
2. Rust/Cargo/cargo-ndk version checks using the existing toolchain.
3. Full repository station/order validation (`tools/check/check.py --check`) and checker negative tests.
4. Page/bridge behavior tests (`tools/check/test_pages.js`).
5. JavaScript syntax checks for Core, Gaming and Core Work tests.
6. The report runner's isolated self-test (passing and failing command cases).
7. `git diff --check`.
8. Full Gradle/JUnit suite (`gradle --no-daemon test --rerun-tasks`).
9. All station JavaScript/page tests (`node tools/check/test_stations.js`).

All checks continue after individual failures. The report contains exact commands, full stdout/stderr, real exit codes, tested commit, environment versions, aggregate status and Git status. A report upload PASS means only that the evidence reached GitHub; it does not mean tests passed.

Reports are committed only to report-only branches and must never be merged into product branches. The runner does not stage unrelated changes or switch the source worktree during report publication. Keep credentials, private keys, signing material and personal data out of test output.

Direct report-runner self-test (for diagnostics only):

```bash
bash tools/check/test-run-and-publish-report.sh
```

Prefer the master entry point so the complete test evidence is uploaded in one run.
