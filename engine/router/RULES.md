# Router: rules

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

1. Routes as the old ModelGate did: the same server, hold, reason and list of servers tried, call by call on one breaker  
   Checked by: RouterTest.sameAsOld (the old ModelGate compiled unchanged; 300 runs, over 3,000 calls)
2. Apps name a job, never a port; a job the table does not declare gets no model  
   Checked by: RouterTest.anUnknownJobGetsNoModel
3. A seat uses only its server and is looked at every time; a chain takes the first free server in order and skips a failed one for 60 s  
   Checked by: RouterTest.aSeatUsesOnlyItsServer, aChainTakesTheFirstFreeServerInOrder, aFailedServerIsSkippedThenTestedOnce
4. Chat's own jobs are never held; an app that could not be confirmed is never treated as Chat  
   Checked by: RouterTest.aBusySeatHoldsAnotherAppButNotChat
5. A wrong model table is refused when it is read, not when a job meets it  
   Checked by: RouterTest.aWrongTableIsRefusedWhenRead


6a. Among the running models Choice decides: the port already picked (the owner's) first, a model that cannot do the job
   out, the table's order until the first one has 6 judged results, then the better proven one; it starts and stops nothing.  
   Checked by: core/work ModelChoiceTest (real record, table and router), modelsasktest.js (the asks), workservicetest.js

## Core composition contract

6. Every public \`engine.*\` operation used by a page must be registered by \`CoreApp.wire\` before provider creation, handled by provider-independent \`EngineApi.handle\`, and implemented by \`Ask.answer\`. Router must not import or register through \`FamilyDataProvider\`; the Core composition root owns that binding. The Core station must declare Router and its required owner stations. Checked by \`node tools/check/test_stations.js engine/router\` and the Router JVM tests.
