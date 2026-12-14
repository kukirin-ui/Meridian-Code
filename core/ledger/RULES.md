# Trust Ledger: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. A record is never changed or deleted; a correction is a new record. A record changed behind the ledger's back is found
   by the next whole check, and the chain stays failed until it is whole again.  
   Checked by: LedgerTest.aChainChecksWholeAndOnlyWhatIsNew.
2. Every field is cut to its limit (64 / 32 / 200 / 64 / 400) before the record is sealed, never after.  
   Checked by: LedgerTest.aChainChecksWholeAndOnlyWhatIsNew (a 999-character reason is kept as 400 and still checks).
3. The seal is made of the record written exactly as Android's org.json writes it, so the chains already on phones check.  
   Checked by: LedgerTest.writtenAsAndroidWritesIt.
4. Before the marker (ledger.sealed-since) a record the old code shortened after sealing counts as shortened; after the
   marker any mismatch is a break.  
   Checked by: LedgerTest.beforeTheMarkerTheOldShorteningIsKnownAfterItNot.
