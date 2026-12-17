# Mind: rules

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

1. A writer claims a source at most once; only Core claims more; an app changes only its own records.  
   Checked by: gradle :library:mind:test (MindTest aWriterClaimsSourceAtMostOnlyCoreMore, anAppsOwnIdChangesInPlaceAnotherAppsIsRefused)
2. The same text is one record; retiring keeps the record whole and nothing is deleted.  
   Checked by: gradle :library:mind:test (MindTest theSameTextIsOneRecord, retireKeepsTheRecordWholeAndNothingIsDeleted)
3. A bench or build result becomes a card only evidence raises; the same configuration is the same card on both sides.  
   Checked by: gradle :library:mind:test (MindTest aBenchResultBecomesACardThatOnlyEvidenceRaises, theSameConfigurationIsTheSameCardAChangedOneAnother; BuildCardTest)
4. A page reads a card family newest first, and only by its start.  
   Checked by: gradle :library:mind:test (MindTest aPageReadsACardFamilyNewestFirstAndOnlyByItsStart)
5. Near duplicates merge into the stronger card; immune cards are kept.  
   Checked by: gradle :library:mind:test (MindCareTest)
15. Core's page reads records of one kind by id start (the playbooks: skill, pb-) and the count of each trust label.  
   Checked by: gradle :library:mind:test (MindTest aKindIsReadByItsIdStart)
16. One engine: the pages search and sample nothing themselves. MeridianMind.search asks Core's one search (mind.query)
   and shows the mirror's own cards; MeridianMind.rank asks Core's one Thompson sampling (mind.rank, kernel/bandit Arm)
   over the arms mind.outcome teaches. library/search and kernel/text share the one BM25 (Text.bm25Term).  
   Checked by: node tools/check/test_stations.js library/mind (oneenginetest.js); gradle test (MindRankTest, SameAsOldEngineTest)
17. Core's knowledge is four databases, each with its owner (Split: learning, fixes, knowledge, ledger), each one writer
   and 3 to 6 read-only readers, half the CPUs (kernel/db Pool.readerCount) in WAL with a busy timeout; synchronous NORMAL, the ledger FULL. No global
   lock: a writing Mind method holds its own database's writer, a reading one holds nothing; writes reach down the lock
   order only. The old single file is split once, counted per table and kept; a failed split leaves Core on the old file
   and says so in Survival, with the databases' waits.  
   Checked by: gradle :library:mind:test (SplitTest); node tools/check/test_stations.js library/mind (fourdbtest.js)


18. Survival Mode gates mutations only. Read-only Mind calls remain available during RECOVERY and STORAGE_CRITICAL; database writes and explicitly registered non-database writes are gated. Conditional operations such as Reasoner solve/learn gate only the mutating branch.
    Checked by: `MindApiGateTest`; Android handler integration remains to be run.

19. Storage-critical write limits are measured in UTF-8 bytes, not UTF-16 characters, and the gate is checked at the write boundary. Read-only calls remain available during recovery.
    Checked by: MindApiGateTest; Android integration tests to be run.
