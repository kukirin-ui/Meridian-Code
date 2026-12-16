# Parallel: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Parallel's page starts without an error and the Android Lab's self-check passes in it  
   Checked by: tools/check/pageload.js --check parallel; node tools/check/test_stations.js lab/android (selfchecktest.js)
2. The engineering playbooks: four drills run in the Sandbox, a failed one stays SOURCE and is an outcome  
   Checked by: node tools/check/test_stations.js front/parallel (playbookstest.js)
3. Parallel builds into its APK  
   Checked by: CI: the parallel job

## Its own

1. Owner-scoped Termux bridge wrappers must remain thin delegates to `phone/termux-jobs`; never duplicate process or job lifecycle state in ParallelPhone.  
   Checked by: `androidbridgeaudit-test.js` verifies all three wrappers and `PageJobTest` verifies owner/generation isolation.
