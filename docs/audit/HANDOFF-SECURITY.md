# Hand-off security audit (GROK-TASKS-4)

Attack tests in `agent/actions/test/handoffsecuritytest.js`. A test named `HOLE:` that fails is a real finding.

## Step 1: nothing is built or run without the owner

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| outside Me mode, owner says no | held | — | `runBuild` calls `mfConfirm`; no `MeridianBus.work` until yes |
| HOLE: build block inside another fence / quoted text | **HOLE** | important | `buildJob` regex matches across fences; extracts the inner ```build as a job |
| HOLE: build block mentioned in prose | **HOLE** | important | same regex; any ```build … ``` in the answer is extracted |
| language with shell metacharacters | held | — | not accepted as a language |
| request with backticks / $(…) | held (partial) | — | carried as data when the job is accepted; nothing executes in this process |

### Finding

**important** — `buildJob` in `agent/actions/web/chat-agent-actions.js` (the regex around line 233) extracts a ```build block even when it appears inside quoted text, another code fence, or prose. The task requires that text the model only quotes is never sent as a job. The confirm gate still stops the job from reaching Parallel without the owner's yes, but the extraction itself treats quoted blocks as requests.

## Step 2: where the program goes

`meridian-codegen-save.js` (`cleanFolder` / `cleanFiles`).

| Test | Result | Severity | Notes |
|------|--------|----------|-------|
| file path with `..` | held | — | throws "Unsafe generated path" |
| absolute file path | held | — | refused |
| file name with newline | held | — | refused |
| HOLE: file path starting with `~` | **HOLE** | important | `cleanFiles` accepts `~/x.py`; only leading `/` and `..` are rejected |
| folder with `..` | held | — | `cleanFolder` returns "" |
| safe folder | held | — | becomes `$HOME/myproj` |

### Finding

**important** — `cleanFiles` in `fixer/code/web/meridian-codegen-save.js` (the path check around line 17) does not reject a path that starts with `~`. A generated file named `~/x.py` is accepted. Whether the Termux phone.writeFile expands `~` is outside this file; the sanitizer itself lets the name through.

## What held

`..`, absolute paths, and newlines in file names are refused. Folder names with `..` are rejected by `cleanFolder`. Outside Me mode the confirm gate still stops a job from reaching Parallel without the owner's yes. Shell in the language field is rejected; shell in the request is carried as data.
