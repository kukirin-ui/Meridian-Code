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

## What held

Outside Me mode, `runBuild` does not call `MeridianBus.work` until `mfConfirm` resolves true. Shell metacharacters in the language field are rejected. A request that contains shell syntax is passed as a string, not executed here.
