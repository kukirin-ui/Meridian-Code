# Core: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. One family app: its manifest, its page and the stations it needs. No second copy of a rule.  
   Checked by: tools/check/check.py (one class in one place) and the app's build.

## Its own

1. Core's app compiles with every station it is made of.  
   Checked by: CI: core build (.github/workflows)
2. Core's page starts with every capability it asks for handed in.  
   Checked by: node tools/check/pageload.js --check core; tools/check/jsdeps.py --check
3. Core's page renders every section of its scheme.  
   Checked by: gradle :update:setup:test (InventoryTest corePageRendersEverySectionInTheScheme)
4. Core's page is a UEFI frame: EZ Mode and Advanced Mode (tabs, item help, keys); a finished setup opens EZ Mode; dark (neon) at 85 % by default, five styles.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js); gradle :update:setup:test (InventoryTest corePageRendersEverySectionInTheScheme, aFreshInstallOpensSetupAndAFinishedSetupOpensEzMode)
5. A change on the page (the look, the health mode) waits in a list and is applied only on Save & Exit; Discard drops it.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
6. The page reads no hardware: the Platform tab is the profile (hardware/platform), Monitor the readings (tlm.phone); each value says where it came from.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
7. The moving lights stop when the owner says so, or (auto) when the phone is hot, throttling or low and not charging; a page not on screen draws nothing (CoreActivity pauses it).  
   Checked by: on the phone (Look tab; a game in front).
8. Boot shows every model port as Core routes it (how it starts, whether it answers, what runs there on request); Start goes through Core's wake job (RAM first, unless Fit is off), Stop asks twice.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
9. Knowledge shows the Mind by kind and trust, what upkeep would find and the fix library; Theme publishes one look for the whole suite on Save & Exit (prm.theme), and Core's page publishes nothing else.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)

10. Theme Studio edits every part of the suite's theme (a look as the start, colours or a palette from one colour, effects, shape, type, icons, background, one app's changes, the theme as text) in one draft that waits for Save & Exit; contrast is checked as it changes (text 4.5:1, muted text and accent 3:1) and every failure has a one-tap fix. Core's own screen keeps its UEFI look: only the preview card and the background canvas show the theme.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
11. Boot gives every port any model: a file already in ~/models, or a pinned download from the catalog (size and SHA-256). Another file is downloaded by the owner: Boot opens Hugging Face for that port's kind, and the file is then used from ~/models. A checked catalog download becomes the port's model and the port starts with it. Changing the embedding port's model builds the search index again once that port answers. Fit (the RAM check) starts on and can be turned off. Every change is taken back from Boot (Undo, Back to the shipped preset); a removed model goes to a trash Restore empties back, and only Empty the trash deletes, after a second tap. A file a port uses cannot be removed.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js), engine/model-catalog (modelstest.js), engine/port-preset (changetest.js), gradle :core:work:test (HfLinkTest), engine/residency-manager (WakeShellTest fitOffStartsWithoutAReading)
12. Core › Aurora has the Turbo switch: it says what Turbo does and that a restart takes 1 to 4 minutes, shows Core's answer while it works, and ends with what Core set (or why not).  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
13. Setup's Termux card has Set up Termux: it says what Android will ask, puts every step on the work-steps sheet, and when Termux is ready Core's setup goes on by itself. The packages are listed in plain words, as Termux's own, with a mark each and the download size.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
14. Quick Settings › Aurora and Core's Aurora shortcut open Aurora's window where she lives: the first of Chat,
   Parallel, Gaming and NullCloud on the phone, at meridian://open/aurora; with none of them, Core's own Aurora page. A
   tap on the tile closes the shade first (Android 14+ through a PendingIntent) and, on a locked phone, asks to unlock.  
   Checked by: node tools/check/test_stations.js front/shell (shortcuttest.js)
15. Health shows the start-up check's one-tap fixes: Set up Termux for Termux or Termux:API missing, Allow for Termux's
   permission, Repair where Core has one; a finding with no repair says where to do it.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
16. Android's per-app language (Settings › Apps › Meridian Core › Language) lists English and Croatian, the two languages
   whose Android strings exist; Core's screen is a web page that does not follow it yet, so it changes Core's shortcut and
   tile names.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)
17. Core's home-screen widget shows Ask Aurora (her window where she lives), the phone's temperature and the main model's
   state, in words from Core's own readings, read off the main thread; Android refreshes it every 30 minutes and a tap on
   the readings reads them again.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js); care/health GlanceTest for the words
18. Theme Studio's From my wallpaper makes a palette from the accent Android 12+ picked from the wallpaper, staged until
   Save like any palette; Meridian's theme stays the default, and older Android is told it needs 12.  
   Checked by: node tools/check/test_stations.js front/core (uefitest.js)


## Cross-call responsiveness

10. Mind statistics, trust aggregation, upkeep look, fix-library statistics and playbook listings must not execute on the WebView's synchronous bridge. They use `MeridianCore.start` and Core's dedicated knowledge-state executor; page tests must prove that `call` is not used for these methods and that the asynchronous result renders.

11. Aurora's local state read uses `aurora.state` through `MeridianCore.start` and Core's dedicated Aurora-state executor. Do not call the Rust learner/model state aggregation from a synchronous WebView redraw.

12. The Apps roster is a database/package-manager aggregation and must use `MeridianCore.start` on Core's dedicated roster-state executor. Its UI caches the snapshot and renders a checking/error state; tests must reject synchronous `call("roster")`.


19. Every database-backed aggregation or potentially blocking state read used by Core's page must be classified by `CoreActivity.isLong()` and requested with `MeridianCore.start`; never perform Mind, Trust Ledger, family roster, Aurora Rust learner/model, Termux, network or multi-port reads inside a synchronous redraw. Each isolated executor must be shut down with the Activity, and the mock must preserve the JSON callback contract.  
    Checked by: `node tools/check/test_stations.js front/core` (UEFI async bridge regressions); source call-chain audit in `docs/history/audits/CORE_CROSS_CALL_AUDIT_2026-12-17.md`.


20. Every Activity-owned bridge executor has a finite queue and an explicit rejection path. Saturation must return a retryable busy result; it must never run blocking work on the WebView caller thread or allocate an unbounded backlog. Lifecycle resubmission must tolerate saturation. On Activity teardown, invalidate the WebView reference, stop loading, detach the view from its parent, then destroy it.
    Checked by: `node tools/check/test_stations.js front/core` (bridge-contract-test.js); Android WebView lifecycle and renderer-memory validation on device.

21. Core loads the one Voice studio owned by voice/speak; Core › Voice opens that shared studio, not a second implementation. Aurora is named "Aurora, Meridian Intelligent Assistant" in Core's Voice tab.
    Checked by: `node tools/check/test_stations.js front/core` (uefitest.js).
