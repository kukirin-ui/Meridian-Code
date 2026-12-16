# Evidence: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. The same input gives the same output: no clock and no randomness unless they are passed in.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. Secrets never stay in a snapshot: secret-shaped values, secret-named inline assignments and facts, command text, output, and working paths are redacted.  
   Checked by: gradle :fixer:evidence:test (EvidenceTest secretsNeverStay)
2. The first real error is the key: a traceback is read at its exception, node at its error line; signals are named.  
   Checked by: gradle :fixer:evidence:test (EvidenceTest theFirstRealErrorIsTheKey, aTracebackIsReadAtItsException, nodeIsReadAtItsErrorLine, signals)
3. A snapshot lists what it lacks.  
   Checked by: gradle :fixer:evidence:test (EvidenceTest aSnapshotListsWhatItLacks)
