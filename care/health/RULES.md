# Self-check: rules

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

1. Answers as the old code did for the catalogue, recovery, roster, the repair rules and Termux's output.  
   Checked by: HealthSameAsOldTest (old code unchanged, about 11,000 recorded answers), CarriedTest (the old tests).
2. An error no rule knows is shown with its text, never guessed at; the same error repeated is one finding; an error
   already repaired is shown again only when it comes back after the repair.  
   Checked by: SelfCheckTest.everythingWrongInTheOldOrderThenTheNewChecks, anErrorRepairedIsNotShownAgainButANewOneIs.
3. A problem is said once: a pulse or an error whose repair already has its own finding is not listed again.  
   Checked by: SelfCheckTest.everythingWrongInTheOldOrderThenTheNewChecks.
4. Core repairs by itself only in read-write mode, never while autonomy is suspended, only safe repairs, at most 3 a day.  
   Checked by: CarriedTest.coreRepairsByItselfOnlyWhenAllowed, HealthSameAsOldTest.rulesSummaryShownAndFixes.
5. A model port that was not started is not a problem; the Termux bridge is judged only when Termux may run.  
   Checked by: SelfCheckTest.portsNotStartedAreNotProblems, theBridgeIsCheckedOnlyWhenTermuxMayRun.
6. Each thing that can be missing at start is said in plain words, with a repair that asks first or where to tap:
   Termux (Set up Termux), Termux:API (the same), Termux's permission (Allow: Android's prompt), a package or the
   embedding model (Setup names them), a port whose model file is gone (only the owner can choose another), a port that
   should answer and does not, the search index, storage, and notifications. Setup's own Termux step is not said twice.  
   Checked by: SelfCheckTest.eachStartupGapHasItsFinding, setupSaysWhatIsMissing, aPortWhoseModelIsGoneIsItsOwnFinding,
   notificationsOffIsSaid, eachTermuxGapIsItsOwnStep
7. The widget's words (Glance): the battery's temperature or "temperature unknown", the main model port's ready,
   loading, down or not answering; an unknown reading is never shown as a number.  
   Checked by: GlanceTest
