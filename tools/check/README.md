# Test reports and audit master command

From Termux, run the single master entry point:

```bash
cd ~/Meridian-Code && bash tools/check/run-audit-master.sh
```

The master command:
1. Fetches origin and fast-forwards `audit/final-audit-gaming-core-recovery-20261217`.
2. Enters the existing Debian 13 ARM64 proot environment using the established shared home and Termux-prefix binds.
3. Reuses the existing Rust/Cargo installation at `~/meridian-kit/cargo` and Rustup at `~/meridian-kit/rustup`; it resolves Java 17 from Debian's active `java` executable (not the Termux host JVM) and does not reinstall toolchains.
4. Verifies Rust, Cargo, cargo-ndk, Java and Gradle versions.
5. Runs the report-backed suite and publishes every check's output and exit code to a dedicated `test-reports/*` branch.

The suite runs:
1. Bash syntax checks for the report scripts and master entry point.
2. Rust/Cargo/cargo-ndk version checks.
3. The report runner's isolated self-test (passing and failing command cases).
4. `git diff --check`.
5. Fresh Gradle/JUnit execution (`--rerun-tasks`) for `:hardware:profiles:test :core:work:test`, including the Rust host dependency.
6. Gaming station tests.
7. Core Work station tests.
8. Gaming page-load startup check.

All checks continue after individual failures. The report contains exact commands, full stdout/stderr, real exit codes, tested commit, environment versions, aggregate status and Git status. A report upload PASS means only that the evidence reached GitHub; it does not mean tests passed.

Reports are committed only to report-only branches and must never be merged into product branches. The runner does not stage unrelated changes or switch the source worktree during report publication. Keep credentials, private keys, signing material and personal data out of test output.

Direct report-runner self-test (for diagnostics only):

```bash
bash tools/check/test-run-and-publish-report.sh
```

Prefer the master entry point so the complete test evidence is uploaded in one run.
