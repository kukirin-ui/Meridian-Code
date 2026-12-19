# Search: rules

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

1. Finds the same cards, in the same order, with the same scores (to 1e-9) as the old knowledge engine.  
   Checked by: gradle :library:model-context:test (SameAsOldEngineTest everyAnswerIsTheSame)
2. A card named in the question comes first; a short id names only a fix card.  
   Checked by: gradle :library:search:test (SearchRulesTest aCardNamedInTheQuestionComesFirst)
3. Trust scales a score (proven 1.25, verified 1.15, inbox 1, method 0.8).  
   Checked by: gradle :library:search:test (trustScalesTheScore)
4. Fails closed: nothing weak gets in, and the app or helper boost only reorders the cards that pass.  
   Checked by: gradle :library:search:test (failsClosed, theAppBoostOnlyReordersWhatPasses)
5. With three or more word groups, the question's rarest group must be hit.  
   Checked by: gradle :library:search:test (theRarestGroupMustBeHit)
6. route names a helper only from a strong fix card, else "".  
   Checked by: gradle :library:search:test (routeNamesAHelperOnlyFromAStrongFixCard)
