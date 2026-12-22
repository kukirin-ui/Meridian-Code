# Lab

Labs: Parallel's place for testing Android on this phone.

- Kind: service · state: built · after: - · web after: bus/ports, fixer/flow, fixer/repro, hardware/platform, kernel/clock, kernel/page, android, vm, library/card-search, library/mind, library/search, phone/elevation, phone/termux-jobs

## Files

The test engine, the knowledge tree, the library of sources, the GitHub runner, the Android generator and map, and the
Android VM tab (lab/vm). Reproduce and Recipes are the Fixer's now (fixer/repro); a Lab that needs a repair hands the
failure to the Fixer.

- `web/meridian-android-gen.js`
- `web/meridian-android-map.js`
- `web/meridian-labs-engine.js`
- `web/meridian-labs-knowledge.js`
- `web/meridian-labs-library.js`
- `web/meridian-labs-runner.js`
- `web/meridian-labs.js`

## lab.case

`MeridianEngines.ask("lab", "case", { text, log, files, url, caseId })` opens or continues a case in Android Lab (`engine.ask` in lab/android) and runs the analysis that is there. Every finding is measured, given, inferred or from the library; the answer names the next safe step and whether anything was built or proven. A failed test of Labs' last run on this phone (at most a day old) is a measured finding. It starts, approves and changes nothing. The owner has the same under Engineer, Look into it.

## Long-running Android kit jobs

- Kit install, five-app build and backup run as foreground Termux jobs, not detached `setsid` processes.
- When Core is available, `MeridianJobs.run/wait/cancel` owns the job id and its six-hour limit. Without Core, the existing `MeridianPhone.startOwnedJob/jobStatusOwned/cancelOwnedJob` TermuxBridge one-slot fallback, bound to owner `lab-kit` and a generation id owns it.
- The Lab page stores only the active job id/type for reconnecting its own view. It does not create another scheduler, PID registry or shell process-group manager.

- On upgrade, a legacy detached kit process may still be detected by the existing process check. It has no owner/generation token, so the page deliberately does not guess a PID or kill it; the user must stop that legacy process in Termux. All new Lab kit jobs use the shared cancellable owners above.
