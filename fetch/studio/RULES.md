# Studio: rules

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

1. The Studio bridge and Morning Radar compile into NullCloud; fetched bodies are owned by fetch/cache.  
   Checked by: NullCloud Android build and fetch/cache PartStoreTest.
2. A request ID has one active fetch owner. Cancellation must close the active HTTP connection immediately; it must not queue disconnect work behind the same pool's blocking fetch tasks.  
   Checked by: `node tools/check/test_stations.js fetch/studio` (`studio-cancel-test.js`).
3. Cancellation racing with connection creation/registration must still stop the newly opened connection before request processing continues.  
   Checked by: `studio-cancel-test.js` check/open/register race contract.
4. An IOException caused by explicit cancellation is reported as `Stopped.`, not as an ordinary network interruption.  
   Checked by: `studio-cancel-test.js`.
