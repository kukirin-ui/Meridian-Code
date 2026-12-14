# Fetch page: rules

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

1. webGet reaches only Brave's search API and DuckDuckGo Lite, with the old answers ("ERR host not allowed", "ERR HTTP n").  
   Checked by: PageReaderTest.readsTextAsTheOldShell.
2. A page is read only from a public host, also after its redirects; never localhost, *.local or a private address.  
   Checked by: PageReaderTest.onlyPublicHosts, readsTextAsTheOldShell.
3. What the page gets is text: tags, scripts and styles out, at most 4,000 characters; the old words for every refusal.  
   Checked by: PageReaderTest.readsTextAsTheOldShell, textKeepsAtMost4000.
