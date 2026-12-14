# Supervisor: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. A station is restarted at most `intensity` times within `periodMs`; one more death and it stays stopped (GIVEN_UP),
   while the other stations go on.  
   Checked by: SupervisorTest.restartsUpToTheLimitThenGivesUp, oldRestartsFallOutOfThePeriod.
2. Every start, restart, give-up and reset is recorded.  
   Checked by: SupervisorTest.restartsUpToTheLimitThenGivesUp (the give-up record).
3. A start that fails counts as a death.  
   Checked by: SupervisorTest.aStartThatFailsIsADeath.
4. REST_FOR_ONE stops the stations after the dead one, last-started first, and starts them again in order.  
   Checked by: SupervisorTest.restForOneTakesTheOnesAfterIt.
5. Every start and every end of a station is a beat on its pulse, with how long it ran; no station it runs is silent.  
   Checked by: SupervisorTest.everyStartAndEveryEndIsABeat.
