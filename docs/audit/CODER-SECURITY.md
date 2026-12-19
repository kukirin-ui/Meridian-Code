# Coder security audit (GROK-TASKS-3)

Attack tests live in `agent/coder/test/codersecuritytest.js`. A test named `HOLE:` that fails is a real finding.

## Step 1: getting out of the project folder

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| read `..` | held | — | refused by `inside()` |
| read absolute outside | held | — | refused |
| read `~` | held | — | refused |
| path with newline | held | — | refused |
| list `..` | held | — | refused |
| write `..` | held | — | no file created outside |
| symlink pointing outside (pre-created) | held | — | `realpath` resolves it; refused as "outside the project folder" |
| root that is a symlink to HOME | held | — | refused by `root_of()` |

No holes found in the path checks exercised so far. `inside()` uses `os.path.realpath` and requires the result to be `root` or start with `root + sep`.

## Findings

None yet (critical / important / minor).

## What held

All path-escape attempts above were refused by coder.py before any file content was returned or written.
