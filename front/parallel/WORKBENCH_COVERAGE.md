# Parallel Workbench route and action coverage

This is a source-based inventory of the Parallel composition root and its shared-station integrations. It records visible routes and the main action paths found during Agent 08 review; it is not a claim that every device-side workflow has been executed.

## Route coverage

| Route / view | Main responsibility | Integration / action path observed |
|---|---|---|
| Home (home) | Workbench landing and navigation | Parallel navigation state and shared shell/theme capabilities |
| Console (console) | Termux command entry, output, history and job controls | Parallel command/job bridge; shared Termux job service; command status is based on reported exit state |
| Files (files) | Browse and operate on project/device files | File operations through the phone/file and Termux bridge; modifying operations remain subject to the existing approval path |
| Planner (plan) | Plan/work-item workspace | Parallel-owned presentation and navigation; shared project/code tools are separate station assets |
| Diagnose / Fixer (diagnose) | Evidence intake, diagnostic ladder, repair and rollback | fixer/flow + fixer/mbd; repair execution through the existing execution bridge; verification determines repair verdict |
| Debugger (debug) | Source inspection, breakpoints, stepping, pause/stop and one-shot run | fixer/trace-debug engine and shared job open/poll/cancel/drop bridge |
| Labs (labs, plus lab internal view) | Lab modules, Android/lab runners and knowledge | lab/lab, lab/android, lab/vm |
| Coder (coder, plus build internal view) | Code generation, project and Forge workflows | fixer/code and its code-engine / Forge assets |
| Media (media) | Media task, render and diagram workspaces | media/stage, media/render, media/diagram |
| Tools (tools) | Utility/catalog and shortcut entry points | Parallel tool catalogue; shared phone/system and library capabilities where declared |
| Setup / Support / Settings | App configuration and support surfaces | Parallel UI plus shared shell/theme and phone capabilities |

The page also contains setup, support, settings, build, and lab internal view states; these are not all top-level data-view navigation entries.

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
- Debugger commands pass through approve(...) and dbgRun(...); commands not shown for approval are refused. dbgRun also refuses unsafe commands and reports unavailable Termux/Core/job capacity.
- Debugger sessions are watched for app navigation and Core loss. The source documents that live stepping needs Meridian Core; without Core, the Debugger falls back to one-command-at-a-time / one-shot operation.
- Debugger operations include explicit time limits and cleanup paths for lost or stopped sessions.
- Console/job state uses reported exit codes; a missing exit code is not treated as success (covered by the existing jobexittest.js test).
- Source contains explicitly labelled future/coming-soon catalogue entries. These are roadmap entries, not evidence that the underlying capability is currently implemented.

## Focused regression

front/parallel/test/fixerundostate-test.js checks the rollback state transition in the Parallel UI source. The check is designed for the existing station test runner:

    node tools/check/test_stations.js front/parallel

## Integration debt / dependencies for Agent 11

1. Core availability affects Debugger mode: live multi-step sessions depend on Core; the documented fallback is one-shot execution. Preserve this distinction in integration and user-facing status.
2. Shared job bridge is a critical dependency: Debugger and Console rely on the shared open/poll/cancel/drop lifecycle. Parallel should not create a second job scheduler or bypass its result/cleanup semantics.
3. Station-owned scripts remain external contracts: the Parallel UI consumes Fixer, Labs, Media, Coder, Library and phone assets through assets.json and MeridianPage capabilities. Changes to those contracts belong to their owning agents and must be reconciled by Agent 11.
4. Device validation remains outstanding: source review cannot validate Android WebView rendering, Termux permission/availability, Core disconnect behavior on hardware, or actual command confirmation dialogs.

## Validation boundary

- Source-level inspection performed against the working branch and integration-audited.
- Ran `node --check` on the committed rollback regression test: passed. Ran the committed test script in a temporary local fixture using the exact `dgUndo` function and Undo-rendering condition extracted from the branch: all 13 assertions passed.
- Checked all 110 normal `include` + `www` asset mappings in `assets.json` against the repository tree: all 110 target paths exist. The `lazy` entry intentionally maps a script name to its HTML loader and is not a direct file path.
- The full Node station runner was not run: a local Git checkout could not be obtained because this container has no DNS/network access to GitHub, and the supplied `Gazda` source archive was not present (only the Agent 08 instruction file was mounted). The focused test ran against a temporary fixture; this is not a substitute for the full station runner. No hosted CI was requested or relied upon.
- Android/WebView and Termux hardware validation was not run because no Android device runtime is attached to this execution environment.
