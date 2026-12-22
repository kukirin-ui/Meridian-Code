# Nullcloud: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.
   Checked by: Gradle Java dependency validation and `tools/check/check.py --check`.
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.
   Checked by: `tools/check/check.py` and the owning folder guard.
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.
   Checked by the owning supervisor.

## Its own

1. NullCloud's page starts without an error.
   Checked by: `tools/check/pageload.js --check nullcloud` and `node tools/check/test_stations.js front/nullcloud`.
2. The Android bridge exposes every method used by the current page and no retired token/server API.
   Checked by: `front/nullcloud/test/androidbridgetest.js`.
3. Share delivery handles cold-start and already-open text/PDF intents; handled intents are consumed once and PDF extraction reports incomplete/error states accurately.
   Checked by: `front/nullcloud/test/androidbridgetest.js`, `learntest.js` and `savetexttest.js`.
4. Background work stays on the bounded shared task pool. HTTP requests can be cancelled by request ID; Activity destruction disconnects requests and unregisters dynamic receivers.
   Checked by: `front/nullcloud/test/androidbridgetest.js`.
5. PDF imports and cached PDF fetches have a finite input bound and preserve truncation/error reporting.
   Checked by: `front/nullcloud/test/androidbridgetest.js` and `learntest.js`.
6. NullCloud builds into its APK with its declared stations (download, PDF, Studio, cache).
   Checked by: `.github/workflows/nullcloud.yml` and `sh tools/build/build-app.sh nullcloud`.
7. Do not duplicate shared `fetch/download`, `fetch/pdf`, `fetch/studio`, `phone/apps`, `phone/device-actions`, shell, or task-pool behavior.
   Checked by: station dependency review and the bridge regression test.
8. A source's outline is its own headings, and the Studio's picture is what the draft's own text cites; a citation is never
   called a proof. Reading, the Studio's work, starting a model and getting one are runs on the work steps.  
   Checked by: node tools/check/test_stations.js front/nullcloud (picturetest.js)
