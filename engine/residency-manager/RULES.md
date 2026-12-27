# Residency manager: rules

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
6. An idle server sleeps after its minutes without a request or a busy slot, read from /slots; 0 never sleeps, and a server whose /slots does not answer is never put to sleep  
   Checked by: SleepTest (the real start.sh in sh against a stand-in llama-server)
13. A wake after the owner changed the preset replaces a server that runs something else, and measures the memory again once the old one is gone; any other wake leaves a server that answers alone  
   Checked by: WakeShellTest.aChangedPresetReplacesWhatAnswers
11. A server starts only when engine/fit says FIT (TIGHT only when the owner allows it), decided again on the phone at that moment; never on UNKNOWN; virtual RAM only makes the margin smaller, never the need (engine/fit); only demand servers are stopped for room  
   Checked by: WakeShellTest (sh with the real decide.sh: the 2026-12-07 MoE starts at 6,087 MB free; TIGHT waits; NOFIT, RAM Plus, UNKNOWN and no preset never start), ResidencyTest.theScriptStartsOnlyItsPortAndStopsOnlyDemandServersForRoom
12. Aurora's Turbo (Turbo.java) changes a port only when the one Fit says the new run fits: the cores the model is fastest on, every layer on the GPU and the largest context that fits, up to 65,536, counting the memory the running server gives back. When it does not fit, or the Fit cannot tell, it says so and changes nothing. Its changes go through change.sh (each kept, a refused one takes back the ones before), and Off puts back exactly the preset's own values.  
   Checked by: TurboTest (the plan, and its Termux lines run with the real preset tools in a stand-in home)
