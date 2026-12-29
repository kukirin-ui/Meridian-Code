# Model store: rules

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

1. Search and file lists answer as the old shell did: GGUF only, private repositories and mmproj files left out, split
   files grouped in order, the old size label and the recommended file.  
   Checked by: HfClientTest.searchAndFilesAsTheOldShell, theSmallRules.
2. https only, also after redirects; the Hugging Face token is sent only to huggingface.co.  
   Checked by: HfClientTest.searchAndFilesAsTheOldShell (no token to the stand-in host).
3. A refused resume says to delete the partial file. A body over 8 MiB says it is too large. A resume asks for the missing bytes. A dropped line returns the bytes that arrived. A body that changes, and a server that ignores the range, come back as sent.  
   Checked by: HfClientTest.aServerThatDropsChangesIgnoresRangeOrSendsTooMuch
4. With VPN-only on and no VPN, nothing is sent.  
   Checked by: HfBridge (src/android; no JVM test).
