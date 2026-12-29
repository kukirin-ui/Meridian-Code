# Fetch page: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (station import/ownership scan).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. webGet reaches Brave's search API and DuckDuckGo Lite, or the exact HTTPS origin the owner configured for SearXNG/custom search; every redirect must remain on the selected origin and response bodies are capped at 200,000 characters.  
   Checked by: PageReaderTest.readsTextAsTheOldShell, including configured-origin and cross-origin redirect cases.
2. A page is read only from a public HTTPS host; DNS results are pinned to the checked addresses, every redirect is revalidated, and private/shared/reserved addresses are refused.  
   Checked by: PageReaderTest.onlyPublicHosts, readsTextAsTheOldShell (including redirect checks), and PinnedHttpsTest.
3. What the app's page gets is the page itself without programs, styles, drawings and remarks, at most 4 MB, in its own letters (server, byte order mark, meta); the old words for every refusal. What is written on it is found in one place, web/meridian-reader.js.  
   Checked by: PageReaderTest.readsTextAsTheOldShell, textKeepsAtMost4000.

5. research.read sends nothing out while the internet switch is off, does not read a page robots.txt keeps from programs, and says whether the text is from the web or a kept copy.  
   Checked by: node tools/check/test_stations.js fetch/fetch-page (researchtest.js)

4. A caller-owned `FetchCancellation` closes the active stream and connection; cancelled reads return the established refusal/cancellation result and must not continue consuming the response. Existing callers without a token preserve prior behavior. Checked by: `PageReaderTest.pageReaderCancellationClosesActiveRead` and `PageReaderTest.webGetCancellationClosesActiveRead`. Checked by Deck's asynchronous request/token bridge, Chat's Promise-based web pipeline, Stop cancellation, and ChatShell teardown source-contract checks. DNS resolution before connection registration is not interruptible.
