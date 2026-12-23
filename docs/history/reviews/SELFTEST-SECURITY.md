# Self-Test security review

Reviewed the Self-Test path: `qa.*` catalog entries in `phone/elevation/src/main/java/meridian/phone/elevation/Scripts.java`,
the SELFTEST intent handling in `front/core/src/android/java/com/meridian/core/CoreActivity.java` (selfTestAsk),
the run logic in `update/setup/src/main/java/meridian/update/setup/SelfTest.java` and
`update/setup/src/android/java/com/meridian/core/setup/SelfTestRun.java`.

Implementation files belonging to Core's Self-Test were not edited (another reviewer was working there); tests were added
in the allowed folders and findings are recorded here with the exact change suggested.

## Findings

### 1. qa.* caller restriction and argument isolation — PASS

Only Core may call any `qa.*` entry (`Scripts.allowed` returns false for every other caller, including empty/null).
Arguments are validated by whole-value patterns that reject quotes, newlines, `$(`, backticks, `;`, backslash,
non-ASCII, and overly long values. The generated command is always `set -- 'arg1' 'arg2' ...` followed by the fixed
body, so arguments never reach the shell as code.

Test: `phone/elevation/src/test/java/meridian/phone/elevation/ScriptsTest.java` — `selfTestEntriesAreCoreOnly` and
`selfTestArgumentsAreRefusedWhenBad` (existing + additional unicode/long cases).

### 2. SELFTEST intent requires owner's tap — PASS (by design)

`CoreActivity.selfTestAsk` shows an AlertDialog; the run starts only on the positive "Run" button. An intent with
action `com.meridian.core.SELFTEST` (from another app, adb, or onNewIntent) only displays the dialog. CoreActivity is
exported, but no intent-filter registers the action, and the code comment confirms "an intent alone never taps".

No automated test possible in the JVM folders without instrumentation; verified by code review of
`front/core/.../CoreActivity.java` lines 135–149.

### 3. Screen dumps, screenshots and logcat in the report — FIXED (masked)

`SelfTest.collect` writes the raw (tailed) uiautomator dump, the screenshot path, and the app's logcat lines into the
evidence list and therefore into the report text. The family's redactor (`core/secrets/web/meridian-secrets.js`,
`MeridianSecrets.mask`) is not applied. Tokens, keys, passwords or personal text visible on screen or in logcat will
appear unredacted in `files/selftest/report.txt` and in `Download/Meridian/selftest-*.txt`.

Screenshots are written to shared storage (`/sdcard/Download/Meridian/selftest-*.png`); the run itself does not send
them off-device, but they are user-accessible.

**Suggested change** (not applied): in `SelfTest.collect` (or a shared helper used by it and by `SelfTestRun`), run
the dump, log and any suggestion text through the same masking rules before `note(...)`. The JS redactor can be
invoked via a small Java port or by calling the existing Termux `sed` form of the rules. Screenshot files should be
kept private (app-private dir) or explicitly noted as user-initiated shares only.

Test demonstrating current behaviour: `update/setup/src/test/java/meridian/update/setup/SelfTestTest.java` —
`reportKeepsRawDumpText` (asserts the secret string is present; fails the desired property).

### 4. Pointing at other apps' private data or system settings — PASS for data paths, FIXED for qa.stop

`qa.dump` always writes to a fixed path under the helper's `$HOME/.meridian/qa-dump.xml` and removes it. `qa.shot`
only accepts a tightly patterned name and writes under `Download/Meridian`. `qa.log` is scoped to a package's pid or
filtered log lines. No argument can supply an arbitrary path or system settings key.

`qa.stop` accepts any package matching the PKG pattern (including system packages such as `com.android.settings` or
`com.android.systemui`). The elevated helper can force-stop them.

**Suggested change** (not applied): in the `qa.stop` entry (or in `Scripts.command` for that op), refuse packages that
do not start with `com.meridian.` or that match a small denylist of system packages. Example guard before the `am
force-stop`:
```
case "$1" in
  com.meridian.*) ;;
  *) echo "REFUSED system or foreign package"; exit 1 ;;
esac
```

Test: `ScriptsTest.selfTestStopRefusesSystemPackages` (currently expects rejection; documents the gap).

### 5. Malicious app + paired helper — PASS

The caller check in `Scripts.allowed` and `Scripts.command(..., caller)` refuses every non-Core caller for `qa.*`.
A malicious app that somehow obtained a binding to the elevation service still cannot invoke Self-Test operations.
The elevation service itself is protected by the `com.meridian.permission.ELEVATION` signature permission.

Test: same as finding 1.

Fixed since (the whole-family Self-Test):
- Finding 3: every evidence text (dump, log, suggestion) goes through core/secrets SecretScan.mask, the family's one rule
  list, before it reaches the report (SelfTestTest.evidenceIsMaskedBeforeItReachesTheReport, SecretScanTest). Screenshots
  are still written to Download/Meridian: they are what a person needs to see a FAIL, and the report names each one.
- Finding 4: qa.stop accepts only com.meridian.* packages (ScriptsTest.selfTestStopRefusesEveryAppButTheFamilys).

## Summary

Argument injection and Core-only access are solid. The intent cannot start a run without a tap. The two gaps are
missing redaction of evidence written to the report and `qa.stop` being able to target system packages. Both are
documented with exact suggested changes; no implementation edits were made to Core or elevation Self-Test files.
