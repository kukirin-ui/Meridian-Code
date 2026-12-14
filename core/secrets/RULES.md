# Secrets: rules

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

1. The keys a phone already holds open after the update: the old preferences, Keystore alias, slots and blob format.  
   Checked by: SecretsTest.slotsAreTheOldOnes, theBlobFormatIsLengthIvCiphertext.
2. Only the old providers and "custom" have a key slot; the page's answers (saved, cleared, fail) are the old ones.  
   Checked by: SecretsTest.thePagesAnswers.
3. A key never leaves the station except to the request that uses it; no key is written in a log or sent to the page.  
   Checked by: Secrets has no call that returns a key to the page (the bridge exposes has/save only).
4. A backup or a move to a new phone copies only the small settings named in conf/backup.json (the family's look, Aurora's voice switches, Gaming's profiles): never models, keys, the key store's blobs, pairing tokens, caches or conversations. All five apps use the same rules.  
   Checked by: tools/gen/genbackup.py --check (tools/check/check.py); tools/check/test_check.py cases "backup copies a folder" and "backup switched off in a manifest".
