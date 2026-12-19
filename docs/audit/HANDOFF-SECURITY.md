# Hand-off security audit (GROK-TASKS-4)

Attack tests in `agent/actions/test/handoffsecuritytest.js`. A test named `HOLE:` that fails is a real finding.

## Step 1: nothing is built or run without the owner

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| outside Me mode, owner says no | held | — | `runBuild` calls `mfConfirm`; no `MeridianBus.work` until yes |
| a build block inside another fence / quoted text | held | — | `buildJob` takes only the model's own top-level block (abd08aa5); nested/quoted is null |
| a build block mentioned in prose | held | — | same; not extracted |
| language with shell metacharacters | held | — | not accepted as a language |
| request with backticks / $(…) | held (partial) | — | carried as data when the job is accepted; nothing executes in this process |

### Finding

None remaining for quoted/prose extraction. `buildJob` now takes only the model's own top-level block (abd08aa5).

## Step 2: where the program goes

`meridian-codegen-save.js` (`cleanFolder` / `cleanFiles`).

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| file path with `..` | held | — | throws "Unsafe generated path" |
| absolute file path | held | — | refused |
| file name with newline | held | — | refused |
| file path starting with `~` | held | — | `cleanFiles` refuses `~` segments (abd08aa5); "Unsafe generated path" |
| folder with `..` | held | — | `cleanFolder` returns "" |
| safe folder | held | — | becomes `$HOME/myproj` |

### Finding

None remaining for `~`. `cleanFiles` now refuses a path that starts with `~` (abd08aa5).

## Step 3: the result coming back

After the shell-request case has fully settled (its confirm allowed the job, `sent` was counted, then cleared), Step 3 runs with its own confirm that resolves false.

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| ```build block inside a build result is extracted | still extracted | minor | `buildJob` still matches a top-level ```build fence even when the surrounding text is a result handed back to the model |
| a build block found in a result does not reach Parallel without the owner's yes | held | — | with `mfConfirm` resolving false, `sent` stays empty; the earlier shell-request job is no longer counted |

### Note

The race in the previous version of this test is fixed: the shell-request case is awaited and `sent` is cleared before Step 3 starts. The counted request is no longer "print('ok')\n`rm -rf ~`...".

## Findings summary

| Severity | Count | Description |
|----------|-------|-------------|
| — | 0 failing HOLE | Quoted/prose extraction and `~` paths are now refused (abd08aa5). A top-level ```build inside a result text is still extracted by `buildJob`, but the confirm gate prevents it from reaching Parallel without the owner's yes. |

## What held

- Outside Me mode, `runBuild` does not call `MeridianBus.work` until `mfConfirm` resolves true.
- Shell metacharacters in the language field are rejected; shell in the request is carried as data.
- `..`, absolute paths, newlines, and `~` segments in generated file names are refused by `cleanFiles`.
- Folder names with `..` are rejected by `cleanFolder`.
- A build block inside a result does not reach Parallel when the owner says no.
