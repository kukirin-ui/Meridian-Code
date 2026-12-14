# Database: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. One SQLite interface: every store is written against it and the same SQL runs on the phone and in tests (a real SQLite with FTS5).  
   Checked by: the tests of its implementations: gradle :bus:ports:test, :library:mind:test, :library:test-db:test
2. Pool: one writer and a few readers per file; a read never waits for a write, a connection serves one thread at a time,
  writes take turns, a transaction commits or rolls back, the lock order between databases is kept, slow waits are counted.  
  Checked by: gradle :kernel:db:test (PoolTest)
