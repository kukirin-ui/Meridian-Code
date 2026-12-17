# Test and evidence contract

A test result is valid only for the exact source revision on which it ran.

## Required evidence
For each command, record:
- exact command and working directory;
- commit SHA / branch;
- exit code;
- passed, failed, skipped and not-run counts;
- first useful failure output and its root cause;
- whether the test is static, JVM, Android build, emulator, or physical-device evidence.

## Rules
- Do not copy a pass result from an older archive or branch and attribute it to current HEAD.
- Do not call a check "passed" if it did not execute. Missing Gradle, SDK, NDK, dependencies, device, or network must be reported as a blocker.
- Run syntax checks after changing JavaScript, shell, Python, Kotlin, Java, or native code.
- Add a regression test for every repaired failure, including failure, cancellation, lifecycle, permission, and retry paths where relevant.
- Run the narrow station tests first, then repository-wide checks, then build/test workflows.
- A test count must match the test runner output. Never estimate or inflate counts.
- If a baseline test is already failing, reproduce it on the target SHA and isolate whether the change caused it.


## Cross-component evidence

For a shared or composed feature, tests must cover the changed node and its dependency edges, not only the edited file:

- owner implementation contract;
- every public bridge/provider/port adapter changed;
- representative consumers from each affected app/station;
- failure, timeout, cancellation, retry, pause/resume and destroy paths for asynchronous work;
- data/permission/resource ownership where the dependency graph crosses a subsystem boundary.

The PR must link its dependency-closure matrix and identify tests that could not run. A static source check is not a substitute for a JVM, Android, emulator or device test when those behaviors are involved.
