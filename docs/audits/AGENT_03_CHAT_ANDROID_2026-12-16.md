# Agent 03 — Chat Android & Family Shell audit

**Date:** 2026-12-16  
**Base branch:** `integration-audited`  
**Base commit:** `feb7bea2533b650aee93b47cc39ed1eddb88c257`  
**Work branch:** `engineering/chat-android-share-audit-2026-12-16`  
**Scope:** `front/chat` Android share handling and its integration audit. Shared shell, FilesBridge, Termux jobs, family bus, ports, model routing and central memory were not modified.

## Completed

- Audited Chat's station context, station metadata, rules, manifest, Android share entry points, ChatShell wiring, shared MainActivity intent handoff, Page event bridge, FilesBridge attachment reader, and Chat's jobs/agent-turn integration notes.
- Confirmed the manifest advertises `ACTION_SEND` and `ACTION_SEND_MULTIPLE`; ChatShell installs `MeridianShare`, calls delivery on a new intent, and the shared MainActivity updates the Activity intent before forwarding it.
- Confirmed Chat does not introduce a competing turn engine: the page routes turns through the established MeridianJobs / agent-turn flow; its `startJob` wrapper only labels the existing Termux job for the job panel.
- Fixed URI collection in `ChatShare.streams(Intent)`: `EXTRA_STREAM` and `ClipData` are both collected rather than treating ClipData as a fallback only.
- De-duplicated URI values while preserving first-seen order.
- Isolated malformed parcel handling for the stream extra, ClipData container, and individual ClipData items. Non-URI values in stream extras are ignored without aborting the rest of the list.
- Changed shared text/subject extraction to `getCharSequenceExtra`, matching Android's CharSequence share contract. Malformed extras are treated as absent rather than crashing delivery, and the 100,000-character cap is applied before materializing the final String.
- Restricted attachment candidates to `content://` URIs with a provider authority. File paths and other URI schemes are rejected rather than being treated as shared attachment locations.
- Kept the existing ten-file cap, 10 MB FilesBridge reader, local attachment event pipeline, no-network behavior, and explicit Send action.

## Files changed

- `front/chat/src/android/java/meridian/front/chat/ChatShare.java`
- `front/chat/test/sharetest.js`
- `docs/audits/AGENT_03_CHAT_ANDROID_2026-12-16.md`

## Checks and evidence

- Re-fetched the changed Java source, regression test, and audit report from the work branch after the commits.
- Reviewed the manifest, ChatShell, shared MainActivity and Page handoff paths.
- Ran the committed ChatShare implementation in a local `javac -Xlint:all` harness with minimal Android API stubs. **10/10 runtime checks passed:** SEND merge/order/de-duplication; SEND_MULTIPLE mixed members; malformed EXTRA_STREAM with valid ClipData fallback; malformed individual ClipData item; rejection of file/non-content URI schemes; CharSequence text/subject; one-time intent consumption; malformed text extra; ten-file processing cap; exact skipped-file count.
- The harness validates Java syntax and the tested control flow against the stubs; it is **not** an Android SDK build, Android Gradle test, or real framework/provider test.
- Added matching source-contract assertions to `sharetest.js` for CharSequence handling, malformed non-URI members, and the content-provider URI policy. Separately ran **7/7 focused Node source-pattern checks** against the copied committed Java source; this does not execute `sharetest.js` or the station test runner. The complete station test runner was not executable here because the repository checkout and its Node test dependencies are not present locally.
- The project Library's earlier engineering progress note records that the 57.7 MB Gazda source archive had previously been extracted to `/mnt/data/meridian-audit`. That directory and the archive itself are **not present in this current runtime**; only the Agent 03 Markdown spec is mounted here. The earlier extraction record cannot substitute for access to those source bytes in this execution.
- No local repository checkout, Gradle wrapper execution, Android SDK/NDK build, or physical device is available in this runtime. Outbound Git access is unavailable; repository reads and commits were performed through the connected GitHub integration. No hosted CI was triggered, in accordance with the project rule.
- No physical Android device/share-sheet validation was performed.

## Integration debt for Agent 11

1. **Lifecycle-safe attachment delivery:** ChatShare starts a worker thread which calls the shared `FilesBridge.readShared(Uri)`. FilesBridge exposes no cancellation/completion handle, while the shared `Page.call` posts to the WebView without a destroyed-WebView guard. `MainActivity.onDestroy` calls `app.destroy`, but Chat's destroy hook does not cancel the share worker. If the Activity/WebView is destroyed while a provider read is in flight, the shared reader may still attempt to post an attachment event to the old page. This needs a shared contract decision; Agent 03 did not patch shared modules or create a Chat-only copy.
2. **Provider error-message sanitization:** shared `FilesBridge.read(Uri)` forwards `Exception.getMessage()` to the page as an attachment error. Some content providers may include URI or filesystem details in exception messages. The shared Files station should normalize errors to safe user-facing messages and keep sensitive diagnostics out of page events. Agent 03 did not modify the shared Files station.
3. **URI permission lifetime:** the current reader consumes granted content URIs immediately and does not persist them. This is appropriate for transient share grants, but needs physical-device coverage for providers that delay reads or revoke access during lifecycle changes. Do not assume a content URI is a filesystem path.
4. **Runtime matrix:** exercise SEND and SEND_MULTIPLE from at least two provider apps, with EXTRA_STREAM only, ClipData only, both populated, duplicate URIs, null/malformed entries, more than ten distinct files, unreadable providers, and activity recreation/backgrounding.

## Not verified

- Actual Android Gradle compilation and station tests.
- The full `node tools/check/test_stations.js front/chat` run, including export, starters, accessibility, speed/offline, and drawer tests.
- Android manifest resolution on device, chooser presentation, URI grant lifetime, TalkBack, rotation/recreation, or real provider behavior.
- End-to-end attachment preview, image shrinking, archive/text handling and user-controlled Send on a physical device.

## Status

**PASS WITH LIMITATIONS for the focused source audit, URI collection, extra handling and URI-scheme hardening.**  
**Agent 03 mission remains incomplete** until the repository's full local test/build environment and device/lifecycle validation are available. This report does not sign off the entire Meridian suite.
