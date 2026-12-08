# Residency manager: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. keep, idle, which server a job may start and the start script are the old Core Residency's, answer for answer  
   Checked by: ResidencyTest.sameAsOld (the old code compiled unchanged, 2,500 owner choices and server states)
2. always never sleeps, manual is never touched, a port the table does not declare is manual  
   Checked by: ResidencyTest.theTableDecidesUnlessTheOwnerChose, aWakeNamesAPortOrAJob
3. To make room only other demand servers are stopped, never an always or manual one  
   Checked by: ResidencyTest.theScriptStartsOnlyItsPortAndStopsOnlyDemandServersForRoom
4. A port is started once; a second job waits for the same start  
   Checked by: ResidencyTest.aPortIsStartedOnceAndTheSecondJobWaitsForIt
5. A server never seen after 45 s did not start; one loading is waited for up to 240 s  
   Checked by: ResidencyTest.waitingForAStartedServer
6. An idle server sleeps after its minutes without a request or a busy slot; 0 never sleeps; one watcher per port  
   Checked by: SleepTest (the real script in sh against a stand-in llama-server)
11. The memory check counts what must be in real RAM: Core's figure when it knows the model; else the file, where a MoE the start maps counts at most 3,072 MB and a dense or locked model counts whole  
   Checked by: WakeShellTest (sh on sparse files of real sizes; the 2026-12-07 MoE on 8080 now starts, an 8 GB dense model is still refused at 5 GB free)
