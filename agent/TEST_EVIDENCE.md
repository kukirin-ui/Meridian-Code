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
