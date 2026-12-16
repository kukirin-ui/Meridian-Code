# Turn: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (station import/ownership scan).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. A turn runs its steps as the old shell did: the plan, the tool rounds, then the answer  
   Checked by: AgentExecutorTest.theTurnsSteps, aToolRoundThenTheAnswer
2. Refusals, stops and the review end a turn as before; a promise made in prose is nudged once, not again  
   Checked by: AgentExecutorTest.refusalsStopsAndTheReview, aPromiseInProseIsNudgedOnce
3. The tools it offers are the old definitions; a fetch goes only to allowlisted public HTTPS hosts with DNS pinning and per-redirect validation  
   Checked by: AgentToolsTest.theToolDefinitions, AgentPartsTest.fetchAllowlist
4. Tool calls written as XML are read as the old shell read them  
   Checked by: ToolCallXmlTest
5. Files, quality checks and the calculator answer as the old shell  
   Checked by: AgentToolsTest.filesAsTheOldShell, qualityAsTheOldShell, calculatorAsTheOldShell
6. Chat asks Core which seat answers before each answer and again after a failed one; it never retries on its own  
   Checked by: engine/router RouterTest.aRouteAfterADeadSeat1IsSeat2; tools/check/jsdeps.py (SEAT1_DOWN is gone)
