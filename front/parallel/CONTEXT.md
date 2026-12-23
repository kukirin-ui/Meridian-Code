# Parallel

Meridian Parallel is the Android workbench app. Its page composes the Console, Files, Planner, Fixer, Debugger, Labs, Coder and Media workspaces while delegating shared capabilities to their owning stations.

- Kind: app · state: built · after: front/shell, phone/apps, phone/device-actions, phone/files, fetch/fetch-page, voice/ears, hardware/system, hardware/battery, lab/vm · web after: agent/coder, fixer/code, fixer/error-facts, fixer/flow, fixer/mbd, fixer/repro, fixer/sandbox, fixer/template-repair, fixer/trace-debug, steps, theme, kernel/clock, kernel/page, lab/android, lab/lab, library/heal, media/render, media/stage
- Page dependencies are declared in `station.json` under `web_after`; do not duplicate another station's implementation in Parallel.
- `web/index.html` is the composition root for the Parallel UI and binds the app's navigation, Console, file manager, diagnostic/Fixer workflow, phone controls and workspace pages.
- `web/assets.json` maps shipped assets to their owning stations. Edit the owner file, not a copied/generated asset.
- Fixer diagnosis and repair use `fixer/flow`; code generation and Forge use `fixer/code`; Reproduce and Recipes use `fixer/repro`; debugger behavior uses `fixer/trace-debug`; Android tests use `lab/android` and `lab/lab`; media uses `media/stage`; project-agent behavior uses `agent/coder`.
- Termux execution is mediated by the phone bridge and shared job services. Keep explicit user confirmation for commands that can modify the device or project.
- Sequential Planner runs expose Stop plan and cancel only their active shared job; cancellation blocks queued steps, delayed confirmation callbacks, automatic Fix and verification from starting afterward.
- Run the station checks with `node tools/check/test_stations.js front/parallel` and the repository-wide checks before integration.

## Owner-scoped Termux page bridge

- `ParallelPhone` exposes `startOwnedJob`, `jobStatusOwned` and `cancelOwnedJob` for embedded stations that need the existing one-slot Termux fallback.
- These methods delegate to `phone/termux-jobs` and require both a validated owner key and the current generation id. A stale page cannot cancel another station's job.
- Core-backed long jobs should use `MeridianJobs`; this bridge is the existing no-Core fallback, not a second scheduler.

`ParallelShell` tracks per-Activity `ParallelPhone` and `Ears` sessions in `Map<Activity, Session>` so an old `onDestroy()` after Activity recreation never tears down a newer Activity's bridges.
## Native confirmation on file mutations

- `ParallelPhone` gates `makeDir`, `writeFile`, `removePath`, and `renamePath` (checking both `from` and `to`) with `NativeConfirm.ownPath` and `confirm.ask("file.write", ...)`, returning `{"ok":false,"error":"cancelled"}` when declined.
- Regression coverage: `node tools/check/test_stations.js front/parallel` (`fileconfirmtest.js`).

## Android Lab Self-Check QA hook

- `parallel-qa.js` registers `labs.selfcheck`, invoking `MeridianAndroidLab.selfCheck()` and returning its deterministic structured verdict on `evr.qa` for Core's `SelfTest` `Labs` part.

## The engines without the screen

`web/engine.html` is Parallel's second page: the Fixer, Code on request, the Forge and the Coder, the same files as
index.html in the same order, and nothing that draws or starts by itself. Core has it started when another app asks for
one of these and Parallel is closed (front/shell `EngineService`, core/work `EngineHost`, bus/ports `AskDesk`).
`web/meridian-engine-host.js` gives it what the screen gives index.html: the owner's word on a change (`owner.ask`, a
notification). Its Termux jobs go through Core by themselves (phone/termux-jobs `MeridianJobs.script`). An engine file added to index.html
that these need goes into engine.html too: `test/enginepagetest.js` runs a repair and a project through the page itself.
