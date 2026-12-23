# Parallel IDE / Fixer Workbench — final audit

Date: 2026-12-16  
Audited base: `integration-audited` at `cf51012b6fe0bca68bc224672b914ab0590a47c9`  
Earlier Parallel UI integration: PR #38, merged as `6db8f2980d594445d13e371bad6f98011b92d246`  
Parallel Android integration: PR #42, merged as `cf51012b6fe0bca68bc224672b914ab0590a47c9`

## Scope and ownership

Reviewed the current Parallel composition root, its route/action wiring, the Android phone bridge and its PDF/TTS/platform-key paths, the Parallel station metadata, the existing Parallel regression-test inventory, and the documented shared-station integrations.

No files under `fixer/*`, `kernel/*`, `phone/termux-jobs`, Core, or other shared modules are changed. Parallel consumes their existing interfaces.

## UI and action audit

| Surface | Handler / API path | Result and guard observed |
|---|---|---|
| Console | command submit → Parallel `exec` → shared job open/poll/cancel/drop | Output is appended to the active session; status uses the reported exit code. Missing exit status is not treated as success. Stop cancels the active job. |
| Console sessions | New, Rename, Wrap, Clear, Delete | New/rename update session state; clear/delete are blocked while a command is busy; destructive session actions use `mfConfirm`. |
| Files | browse/edit/save/rename/move/copy/zip/delete through the phone/file bridge | File mutations use the existing bridge. Multi-file and single-file deletion require confirmation; no second file-operation engine is introduced. |
| Planner | Run / Run from here → sequential `runStep` → shared `exec` | Each step reports running/done/fixed/failed/opened/not-run and keeps the last output tail. A Termux handoff is not reported as completed. Failed steps can use the existing Fixer recipe; preflight checks are read-only. |
| Planner Stop | visible Stop plan → captured shared job handle → `jobCancel` | Queued steps become Not run; cancellation blocks delayed danger-confirmation callbacks, post-cancel auto-Fix, verification and subsequent steps. Other Plan actions are disabled while a sequence runs. |
| Fixer | Diagnose → evidence/model → CHECK → offered REPAIR → verification | Evidence, alternatives, weak evidence and repair confidence are presented; a command submission alone is not treated as a verified repair. |
| Fixer Undo | `dgUndo` → shared execution bridge → rollback exit code | Exit 0 marks the step undone and clears a successful verdict. Failed rollback remains failed, preserves the repair verdict and keeps the Undo retry action. Busy/replay guards remain in place. |
| Debugger | approve sheet → debugger API → shared job lifecycle | Commands require explicit approval; session output/status and cleanup paths are present. |
| Labs / Coder / Media | Parallel navigation and owning station scripts via `assets.json` | Parallel delegates rather than duplicating these engines. Their known shared-owner gaps are listed below. |
| PDF export | `data-pdf` handler → `MeridianPhone.savePdf` → Android document picker → `window.onPdfSaved` | Save/cancel/fail is reported to the page; input is bounded and only one picker request is pending. The follow-up uses Android's Unicode-capable system font and `PdfDocument` text layout, wraps text to page width, paginates long reports, and includes the notes heading, each note entry from the supplied JSON array, and the disclaimer already supplied by the page. |

### Undo and redo semantics

Fixer Undo is a rollback command supplied by the owning repair recipe. It is not a general inverse-operation engine. A failed rollback remains retryable and does not erase the successful repair verdict. There is no separate Fixer Redo API in the Parallel UI contract. The `dgredo` action re-runs a diagnosis, not a rollback. A true Redo feature would need an explicit, safe re-apply contract from the owning Fixer engine; Parallel must not simulate one.

### Destructive-operation confirmation

The source uses explicit confirmation for risky Planner commands (`rm -rf` and `curl | sh` patterns), debugger command approval, file deletion, generated-file overwrite, diagnostic-history wipe, and session clear/delete. Client deletion uses a two-step arm/confirm control. The Plan only executes after Run, and its dangerous-command confirmation is rechecked against cancellation before execution.

### Output, logs and Android bridge

- Console and Planner preserve command output tails and distinguish exit 0, non-zero, missing exit code and Termux handoff.
- Debugger, Coder/Forge, Media and Labs use their owning modules and existing status/log paths.
- ParallelPhone delegates Termux, files, apps and device operations to the existing bridges.
- ParallelShell releases ParallelPhone/TTS on WebView destruction. TTS initialization failure releases the engine for a later retry; pending speech is cleared on destroy. The page does not directly expose a Parallel voice-selection feature.
- Encrypted platform-key writes validate the UTF-8 payload against the total ciphertext-file bound and use a synced temporary file followed by atomic replacement where supported.

## Parallel-owned issue fixed in this follow-up

The existing PDF writer used `T*` without setting text leading, so lines could overlap. It encoded content as US-ASCII, losing Croatian diacritics, and ignored the `head` and `footer` fields supplied by the page. The follow-up replaces the handwritten PDF syntax with Android `PdfDocument`, uses the system sans-serif font for Unicode text, wraps to the actual page width, paginates long reports, includes the notes heading, renders each note array item as its own readable entry, includes the disclaimer, and bounds the rendered line count. Regression source-contract checks were added.

## Shared-owner integration debt — record for the shared phase

1. `media/stage`: model-backed solve/question has no user-facing Stop; the path does not expose a cancellable job handle and inherits the shared long timeout.
2. `lab/lab`: detached install/build/backup jobs have no Stop/cancel control; the current log watch is one-shot.
3. `media/stage`: picker/reader format mismatch — resolved in PR #61 by removing `.blend` from the advertised picker formats; Blender import remains unsupported.
4. Debugger live multi-step sessions depend on Core; preserve the documented one-shot fallback when Core is unavailable.
5. The shared job bridge remains the lifecycle owner for Console, Planner and Debugger. Do not add a Parallel-specific scheduler.
6. Fixer exposes rollback commands but no explicit Redo contract. If Redo is required, define it in the owning Fixer engine with its own re-apply, confirmation and verification semantics; do not simulate it in Parallel.

These are not modified here because they belong to the named owning stations.

## Static source inventory

The current `front/parallel/web/index.html` is approximately 916 KB / 10,403 lines. The static scan found 230 distinct literal element IDs, 150 distinct `getElementById` references and 125 `.onclick` assignments, plus delegated `data-*` handlers. Some IDs are generated by dynamic templates, so a text-only reference comparison is not a runtime DOM validation. Duplicate literal IDs occur in mutually exclusive/dynamic templates and must be checked in a rendered DOM before treating them as duplicate live elements.

## Regression tests and execution boundary

The current Parallel test directory contains nine JavaScript regression files:
- `androidbridgeaudit-test.js`
- `feedcardtest.js`
- `fixertabstest.js`
- `fixerundostate-test.js`
- `jobexittest.js`
- `phoneopstest.js`
- `plancancel-test.js`
- `plansteptest.js`
- `playbookstest.js`

The requested command `node tools/check/test_stations.js front/parallel` and the complete nine-file runner were **not executable in the available runtime**: no local Meridian-Code checkout or source archive is mounted, and the runtime cannot resolve GitHub for a clone. The remote GitHub source API was used for source inspection, not as a substitute for running the repository's Node test runner. All nine current test files were syntax-parsed in the available JavaScript runtime. Three source-backed regression scripts (`androidbridgeaudit-test.js`, `fixerundostate-test.js`, `plancancel-test.js`) were executed against the fetched branch source through an in-memory filesystem shim: 18 Android bridge/PDF assertions, 13 Fixer Undo assertions, and 13 Planner cancellation assertions passed. The other six tests require the repository testkit/browser/runtime and were not executed. The complete station runner remains pending.

Also not run: Android/Gradle compilation, APK build, Android WebView/Termux interaction, device-side document picker, TTS lifecycle on hardware, and touch/IME/performance tests. No hosted CI was requested or relied upon.

**Status: PASS WITH LIMITATIONS.** Source review and targeted Parallel-owned PDF correction completed. Full station tests and device validation remain unverified.
