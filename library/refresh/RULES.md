# Refresh: rules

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

1. Cards are refreshed only when the version changed; ids are stable and valid.  
   Checked by: gradle :library:refresh:test (RefreshCardsTest dueOnlyWhenTheVersionChanged, idsAreStableAndValid)
2. The shipped history becomes one card per release; a changed release changes only its fingerprint.  
   Checked by: gradle :library:refresh:test (RefreshCardsTest theShippedHistoryBecomesOneCardPerReleaseAndWhatsNew, aChangedReleaseChangesOnlyItsFingerprint)
3. The shipped manual becomes cards; bad, empty, duplicate and gone entries do not.  
   Checked by: gradle :library:refresh:test (RefreshCardsTest theShippedManualBecomesCardsAndBadEntriesAreNot, duplicatesEmptyNewestAndGone)


4. A partial refresh must not advance the stored Core version; failed retirements stay tracked for retry, and Pulse/ledger report partial rather than refreshed.
   Checked by: RefreshCardsTest.dueOnlyWhenTheVersionChanged; Android Refresh.run integration test still required.
