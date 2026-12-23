# Memory guard: rules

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

1. The system and each process change memory state only past a gap (no flapping), and the worst state wins.
   Checked by: gradle :hardware:memory-guard:test (MemRulesTest systemHysteresisDoesNotFlap, processHysteresis, worstWins)
2. /proc/meminfo is read strictly and a percent outside 0..100 is refused.
   Checked by: gradle :hardware:memory-guard:test (MemRulesTest meminfoParsing, percentIsChecked)
3. The trim level and the shown state follow the memory state.
   Checked by: gradle :hardware:memory-guard:test (MemRulesTest trimLevels, rendererFollowsTheState)
4. The biggest processes come first (PSS, else RSS); nothing readable is nothing, not zero.
   Checked by: gradle :hardware:memory-guard:test (MemTopTest)
5. When Samsung RAM Plus is enabled and valid active swap readings exist, system pressure uses physical plus virtual capacity; physical share remains separately reported. When disabled or unknown, physical RAM alone is used. Swap is never counted twice.
   Checked by: gradle :hardware:memory-guard:test (MemRulesTest percentIsChecked); Core telemetry review.
6. A pause is a real one: a Termux job stands still with every process it started and goes on where it was when its share is back; Core's own jobs wait at goOn(); an idle model port is stopped. What cannot be paused now keeps its share and is said to run.
   Checked by: GovernorTest (aPausedJobIsLetGoOnOnceWhenItsShareIsBack, aJobThatCouldNotBePausedOrIsOverIsNotResumed), TermuxWireTest.aHeldJobStandsStillAndGoesOn, native/wire tests/line.rs (also when Core dies, and the time limit)
