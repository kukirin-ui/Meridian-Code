# Meridian NullCloud

- Kind: app · state: built · after: front/shell, phone/apps, phone/device-actions, fetch/download, fetch/pdf, fetch/studio, kernel/tasks · web after: fetch/fetch-page, fixer/flow, steps, theme, kernel/clock, kernel/page, media/diagram
- The screen and Activity lifecycle belong to `front/shell` (`com.meridian.shell.MainActivity`). NullCloud contributes `NullShell`, `NullPhone`, `NcBridge`, `NcFamily`, `FamilyAsk` and the Studio page integration.
- `NullPhone` is the narrow `window.MeridianPhone` surface. Device actions and app launching delegate to `phone/device-actions` and `phone/apps`; URL opening delegates to the shell's `Links.allowOpen`.
- `NcBridge` is `window.NC`. It owns only NullCloud-specific page operations and adapters. PDF extraction, page/network fetching and Studio are implemented by `fetch/pdf`, `fetch/download` and `fetch/studio`; bounded background work uses the shared `kernel/tasks` pool.
- Share intents are received by the shell and delivered through `ShellApp.newIntent` or `NullPhone.ready`. Text reaches `window.ncShared`; PDF URIs go to the existing `NcPdf` extractor.
- The old token/server/request API is retired. Do not restore it. Do not add a second implementation of shared station capabilities.
- Android bridge callbacks, receiver registrations, HTTP connections and background pool holds must be released with the Activity lifecycle.

DownloadManager model downloads call the shared Net.check policy before a request is enqueued. Page fetches, Studio browser requests and radar jobs use their existing network-gated owners; do not add a direct HTTP path here.

## Native confirmation lifecycle and incoming shares

- `NcBridge` exposes `confirm()` and `NullShell.pause()` clears `NativeConfirm` on Activity backgrounding.
- `window.ncShared` prefills `state.src` and preselects `state.action` from `subject="nullcloud:action=<id>"` without auto-running `runAction`.
- Regression coverage: `node tools/check/test_stations.js front/nullcloud` (`securityguardtest.js`).
