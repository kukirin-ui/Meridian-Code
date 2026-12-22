# Studio

NullCloud's Research Studio fetch bridge and Morning Radar.

- Kind: service · state: built · after: fetch/download, fetch/cache, fetch/pdf, phone/net-switch

## Files

- `src/android/java/com/meridian/nullcloud/NcStudio.java`: window.MeridianStudio fetch, parts, cancel, drop, cache, clear and web pane.
- `src/android/java/com/meridian/nullcloud/NcRadar.java`: scheduled and on-demand Morning Radar.
- Fetched bodies and part storage belong to `fetch/cache`; this station does not introduce another content store.

## Fetch lifecycle

- Each fetch has a request ID and tracks its active `HttpURLConnection` in `live`.
- Stop marks the ID cancelled and disconnects its active connection synchronously. It must not enqueue disconnect on the same worker pool that may be blocked in connect/read.
- The worker checks cancellation before opening each redirect hop, immediately after publishing a newly opened connection into `live`, and while streaming response parts. The post-registration check closes the race where Stop arrives between the preflight check and `live.put`.
- An IOException after explicit cancellation is surfaced as `Stopped.`; ordinary premature network termination remains a distinct error.
- Regression contract: `node tools/check/test_stations.js fetch/studio` (`studio-cancel-test.js`).

The embedded browser checks the shared network policy before opening and on every WebView resource/navigation request. It permits HTTPS and explicitly local destinations only; app/master/hard-offline changes are enforced while the page remains open.
