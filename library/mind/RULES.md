# Mind: rules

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

Written when the station is built: each rule with the test that checks it.

## Its own

1. A writer claims SOURCE at most; only Core's own evidence raises a trust further  
   Checked by: MindTest.aWriterClaimsSourceAtMostOnlyCoreMore
2. The same text is one record; an app's own id changes in place, another app's id is refused  
   Checked by: MindTest.theSameTextIsOneRecord, anAppsOwnIdChangesInPlaceAnotherAppsIsRefused
3. Nothing is deleted: retire keeps the record whole  
   Checked by: MindTest.retireKeepsTheRecordWholeAndNothingIsDeleted
4. A learner reports only its own outcomes, reward 0 to 1; a record that proves useful ranks higher  
   Checked by: MindTest.aLearnerReportsOnlyItsOwn, queryFindsByWordsAndUseRaisesARecord
5. A bench result is a card whose id is its configuration; one bench makes it OBSERVED at most, real use VERIFIED, a failed run UNVERIFIED  
   Checked by: MindTest.aBenchResultBecomesACardThatOnlyEvidenceRaises, theSameConfigurationIsTheSameCardAChangedOneAnother, aBuildCardCarriesWhatItNeeds

