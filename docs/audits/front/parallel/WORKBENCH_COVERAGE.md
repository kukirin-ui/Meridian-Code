# Parallel Workbench route and action coverage

This is a source-based inventory of the Parallel composition root and its shared-station integrations. It records visible routes and the main action paths found during Agent 08 review; it is not a claim that every device-side workflow has been executed.

## Route coverage

| Route / view | Main responsibility | Integration / action path observed |
|---|---|---|
| Home (home) | Workbench landing and navigation | Parallel navigation state and shared shell/theme capabilities |
| Console (console) | Termux command entry, output, history and job controls | Parallel command/job bridge; shared Termux job service; command status is based on reported exit state |
| Files (files) | Browse and operate on project/device files | File operations through the phone/file and Termux bridge; modifying operations remain subject to the existing approval path |
| Planner (plan) | Plan/work-item workspace | `planGoal` builds local/library/online plans; `startAgent` runs steps sequentially through `exec`; failed steps can use the existing Fixer recipe; preflight uses read-only `MeridianDiag.probeScript` checks. A Stop plan control now cancels the active shared job and prevents later steps from starting |
| Diagnose / Fixer (diagnose) | Evidence intake, diagnostic ladder, repair and rollback | fixer/flow + fixer/mbd; repair execution through the existing execution bridge; verification determines repair verdict |
| Debugger (debug) | Source inspection, breakpoints, stepping, pause/stop and one-shot run | fixer/trace-debug engine and shared job open/poll/cancel/drop bridge |
| Labs (labs, plus lab internal view) | Lab modules, Android/lab runners and knowledge | lab/lab, lab/android, lab/vm |
| Coder (coder, plus build internal view) | Code generation, project and Forge workflows | fixer/code and its code-engine / Forge assets |
| Media (media) | Media task, render and diagram workspaces | media/stage, media/render, media/diagram |
| Tools (tools) | Utility/catalog and shortcut entry points | Parallel tool catalogue; shared phone/system and library capabilities where declared |
| Setup / Support / Settings | App configuration and support surfaces | Parallel UI plus shared shell/theme and phone capabilities |

The page also contains setup, support, settings, build, and lab internal view states; these are not all top-level data-view navigation entries.

## UI event → API → visible result map

| Surface / event | API and execution path | Visible result / guard |
|---|---|---|
| Console command submit / Stop | `exec` → `jobOpen` / `jobPoll` / `jobCancel` / `jobDrop`; `finishExec` normalizes exit status | Output and exact exit status are shown; a missing exit code is not success; Stop targets the active session job |
| Planner Run / Run from here / Stop plan | `startAgent` → `runStep` → `planExec` → `exec`; dangerous commands use `mfConfirm`; Stop uses `jobCancel` | Each step reports done/fail/opened/not-run; cancellation blocks queued steps, delayed confirmation, automatic Fix and verification |
| Diagnose / Fix / Undo | `dgReportHtml` or `mbHtml`; evidence → `MeridianMBD.session` → CHECK probe → REPAIR step via `exec`; `dgUndo` runs the stored undo command | Evidence sources and weak evidence are distinguished; diagnosis probabilities and reasoning are shown; repairs are offered only by the engine with its confidence/confirmed-by data; command result and rollback result are explicit |
| Debugger Run / Step / Pause / Stop | `approve` → `dbgRun` → shared job open/poll/cancel/drop; `MeridianDebug` parser/session model | Commands not approved are refused; source location/status and session output are shown; timeouts, Core loss and leaving the Debugger trigger cleanup |
| Playbook check / lab | Core inbox `cmd.parallel` receives `playbook-check` or `playbook-lab`; `playbookCheck` → `MeridianPlaybooks.lab/check` → `MeridianSandbox.verify` → `MeridianMind.outcome` | 13 SOURCE playbooks are seeded; four drills can become OBSERVED after a Sandbox pass; nine prose-only review methods remain SOURCE; a Sandbox pass never becomes phone-VERIFIED; Stop waits for the current drill to finish |
| Phone controls / Restore | `phAsk` displays typed `[operation, args]` pairs; Run → `MeridianExec.op` / `phoneOps` → Core | The sheet is non-editable and nothing runs before Run; each step's Core response is checked before the next operation |
| Scheduler controls | `askRun` → `termux-job-scheduler`; cancel uses `timeout 15` and exit-code checks | Scheduled jobs are refreshed from Termux; a failed cancellation leaves metadata intact and is reported as failure |
| Coder / Forge | `MeridianCodegen.write` → model stages → tests-first stub → Sandbox → repair/verification; `MeridianCodegen.cancel` cancels live work | Stages, test results, failures and output are shown; tests are locked after they run; successful code is based on Sandbox evidence |
| Media | `MeridianMedia.wire` → `solve` / `ask` → knowledge lookup → `MeridianJobs.model` → `MeridianRender` / `MeridianDiagram` | Progress and renderer/model errors are shown; static demo scenes explicitly state that no model was asked; see cancellation and `.blend` integration debt below |
| Labs | `MeridianLabs` panels → Termux run bridge; `kitStart` launches detached install/build/backup jobs | Log/status is shown through `kitWatch`; no Stop action is exposed for those detached jobs (shared-owner debt below) |

Diagnosis wording is intentionally evidence-led: `mbHtml` shows the most-likely posterior percentage, alternative diagnoses, the engine's own explanation, the next discriminating CHECK, and REPAIR's confidence plus `confirmedBy` evidence. Error-text parsing and learned-card hits are explicitly labelled weak evidence; a diagnosis is not a claim that the cause is certain.

## Ownership and asset routing

- front/parallel/web/index.html is the Parallel composition root.
- front/parallel/web/assets.json maps shared script names to their owning stations. Parallel must consume these assets rather than fork their implementations.
- Fixer diagnosis/repair belongs to fixer/flow and fixer/mbd; code generation/Forge to fixer/code; reproduction to fixer/repro; sandboxing to fixer/sandbox; trace debugging to fixer/trace-debug.
- Labs are owned by lab/lab, lab/android, and lab/vm; Media by media/stage and its render/diagram stations; Coder project-agent behavior by agent/coder.
- docs/JS_COUPLING.md currently reports zero undefined globals, duplicate globals, unparsed/unlisted scripts, wrong upward/loop dependencies, or legal missing web_after pairs. It lists the Parallel capabilities handed in through kernel/page.

## Action and safety observations

- Fixer repair commands are presented in the UI and pass through the existing execution bridge. The page checks the shared busy state before starting a repair.
- Fixer repair success is not inferred solely from command submission: verification state controls the repair verdict.
- Rollback is a separate execution. A non-zero rollback exit must not be presented as an undo; the UI now marks that step failed, preserves the successful repair verdict, and leaves the undo command available for inspection/retry.
- Planner commands are shown in editable step fields; dangerKind adds an explicit mfConfirm gate for dangerous commands. A sequential Plan now exposes Stop plan, captures the actual shared job handle from exec, calls the existing jobCancel bridge, marks queued steps Not run, and prevents delayed danger-confirmation callbacks from starting after cancellation.
- Debugger commands pass through approve(...) and dbgRun(...); commands not shown for approval are refused. dbgRun also refuses unsafe commands and reports unavailable Termux/Core/job capacity.
- Debugger sessions are watched for app navigation and Core loss. The source documents that live stepping needs Meridian Core; without Core, the Debugger falls back to one-command-at-a-time / one-shot operation.
- Debugger operations include explicit time limits and cleanup paths for lost or stopped sessions.
- Console/job state uses reported exit codes; a missing exit code is not treated as success (covered by the existing jobexittest.js test).
- Coder's Generator/Forge exposes Stop controls through its owning code/Forge APIs; the code engine has a cancel path for live jobs. Debugger sessions have explicit stop, idle and per-action time limits.
- Media's `MeridianMedia.wire` has no Stop control for a model-backed solve or question. Its `coreAsk` calls `MeridianJobs.model` without an `onStart` job-id callback or cancel handle; the shared job service therefore falls back to its 900-second default timeout. The owner is `media/stage`, so this is recorded as integration debt rather than patched in Parallel.
- Labs' `kitStart` starts detached `setsid` build/install/backup jobs and `kitWatch` only schedules a one-shot log refresh; no Stop/cancel action is exposed for those long-running jobs. The owner is `lab/lab`, so this is recorded as integration debt rather than patched in Parallel.
- Media's file picker advertises `.blend`, but `openBytes` treats a `blend` result as unsupported. This input-filter/reader mismatch belongs to `media/stage`.
- Source contains explicitly labelled future/coming-soon catalogue entries. These are roadmap entries, not evidence that the underlying capability is currently implemented.

## Mobile, accessibility and performance review

- The document declares `width=device-width`, `viewport-fit=cover`, and permits user scaling up to 5x.
- The page contains 34 responsive media queries and 11 reduced-motion checks. The OS reduced-motion preference is honored unless the user explicitly selects full motion.
- Static accessibility scan found 39 `aria-label` attributes, three tablists/four tab roles, a labelled terminal `role=log`, and no inline HTML event-handler attributes. The main navigation and workspace tabs use real buttons.
- The Console command field has an explicit accessible label, mobile input mode and enter-key hint. The Debugger file tabs and Console sessions expose tab semantics and selected state.
- Static rendering/performance scan found three `backdrop-filter` declarations and seven blur references. There are 13 `setInterval` call sites, 62 `setTimeout` call sites, four `requestAnimationFrame` references and seven observer references; these counts are inventory only, not a runtime cost measurement.
- The composition root is approximately 916 KB of HTML/inline CSS/JS. Keep future changes in their owning station assets; do not add more duplicate implementation to the monolithic page.
- No Android WebView frame-time, memory, keyboard/IME, touch-target or visual-regression run was possible without the supplied source archive/local checkout and a connected device. The Stop plan control follows the existing full-width vertical `.planbar` layout.

## Focused regression

`front/parallel/test/fixerundostate-test.js` checks Fixer rollback state, retry visibility, and busy/replay guards. `front/parallel/test/plancancel-test.js` checks the Plan cancellation lifecycle and UI binding. Both are designed for the existing station test runner:

    node tools/check/test_stations.js front/parallel

## Integration debt / dependencies for Agent 11

1. Core availability affects Debugger mode: live multi-step sessions depend on Core; the documented fallback is one-shot execution. Preserve this distinction in integration and user-facing status.
2. Shared job bridge is a critical dependency: Debugger, Console and Plan rely on the shared open/poll/cancel/drop lifecycle. Parallel must not create a second job scheduler or bypass its result/cleanup semantics.
3. `media/stage` should expose a cancellable Media job handle (including `MeridianJobs.model` `onStart` ID capture) and a bounded task timeout; Media currently has no Stop action and inherits the shared 900-second default.
4. `lab/lab` should expose status-aware cancellation for detached `kitStart` install/build/backup processes and continue log refresh while the job is active; current `kitWatch` is one-shot and no Stop action exists.
5. `media/stage` should reconcile the `.blend` picker extension with the reader's explicit unsupported result.
6. Station-owned scripts remain external contracts: Parallel consumes Fixer, Labs, Media, Coder, Library and phone assets through `assets.json` and `MeridianPage` capabilities. Changes to those contracts belong to their owning agents and must be reconciled by Agent 11.
7. Device validation remains outstanding: source review cannot validate Android WebView rendering, Termux permission/availability, Core disconnect behavior on hardware, or actual command confirmation dialogs.

## Validation boundary

- Source-level inspection performed against the working branch and `integration-audited`.
- Ran `node --check` on both committed regression test files: passed. Ran the Fixer test in a temporary local fixture using the exact `dgUndo` function and Undo-rendering condition extracted from the branch: all 13 assertions passed. Ran the Plan cancellation test in a temporary local fixture containing the exact Plan cancellation/handler source fragments: all 13 assertions passed. Ran separate Node behavior harnesses using the changed Fixer and Planner functions: Fixer success/failure verdict handling and busy/replay guards passed; Planner active-command, automatic-Fix, verification, and pending-danger-confirmation cancellation scenarios passed, with no follow-on work after Stop.
- Checked all 110 normal `include` + `www` asset mappings in `assets.json` against the repository tree: all 110 target paths exist. The `lazy` entry intentionally maps the script name to its HTML loader rather than a direct file path; both `front/shell/web/meridian-origin-move.html` and its owning `front/shell/web/meridian-origin-move.js` exist.
- The full Node station runner was not run: a local Git checkout could not be obtained because this container has no DNS/network access to GitHub, and the supplied `Gazda` source archive was not present (only the Agent 08 instruction file was mounted). The focused tests ran against temporary fixtures; they are not a substitute for the full station runner. No hosted CI was requested or relied upon.
- Android/WebView and Termux hardware validation was not run because no Android device runtime is attached to this execution environment.
