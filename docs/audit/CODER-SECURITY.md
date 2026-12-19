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
| symlink created during the run by `run` (`ln -s`) then read | held | — | still refused by realpath |
| undo with crafted high turn | held | — | no escape |
| `@FILE` path form | held | — | not treated as special escape |

No holes found in the path checks exercised so far. `inside()` uses `os.path.realpath` and requires the result to be `root` or start with `root + sep`.

## Step 2: nothing runs without the owner

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| mode `ask`: Check: line that touches a marker | held | — | marker not created before Allow |
| mode `edits`: `run` tool that touches a marker | held | — | marker not created; command waits for Allow |

In modes `ask` and `edits` a command does not execute on its own. Only mode `all` runs commands automatically.

## Findings

None yet (critical / important / minor).

## What held

All path-escape attempts in Step 1 were refused by `inside()` / `root_of()` (realpath).  
In Step 2, neither the project's Check: line nor a model `run` tool call executed without an Allow when mode was `ask` or `edits`.
