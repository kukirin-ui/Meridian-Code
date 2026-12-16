# Agent 03 — Chat Android & Family Shell audit

**Date:** 2026-12-16  
**Base branch:** `integration-audited`  
**Base commit:** `feb7bea2533b650aee93b47cc39ed1eddb88c257`  
**Work branch:** `engineering/chat-android-share-audit-2026-12-16`  
**Scope:** `front/chat` Android share handling only. Shared shell, FilesBridge, Termux jobs, family bus, ports, model routing and central memory were not modified.

## Completed

- Audited Chat's station context, station metadata, rules, manifest, Android share entry points, ChatShell wiring, the shared MainActivity intent handoff, the Page event bridge, and the FilesBridge attachment reader.
- Confirmed the manifest advertises `ACTION_SEND` and `ACTION_SEND_MULTIPLE`; ChatShell installs `MeridianShare`, calls delivery on a new intent, and the shared MainActivity updates the Activity intent before forwarding it.
- Fixed URI collection in `ChatShare.streams(Intent)`: `EXTRA_STREAM` and `ClipData` are now both collected rather than treating ClipData as a fallback only. This prevents valid ClipData entries being lost when a sender also supplies an EXTRA_STREAM item.
- De-duplicated URI values while preserving first-seen order, preventing a sender that exposes the same attachment through both Android mechanisms from creating duplicate attachments.
- Isolated malformed parcel handling for the stream extra, ClipData container, and individual ClipData items, so a malformed item does not discard valid entries from the other source.
- Kept the existing ten-file cap, 10 MB FilesBridge reader, local attachment event pipeline, no-network behavior, and explicit Send action.

## Files changed

- `front/chat/src/android/java/meridian/front/chat/ChatShare.java`
- `front/chat/test/sharetest.js`

## Checks and evidence

- Re-fetched the changed Java source and regression test from the work branch after the commits.
- Reviewed the manifest, ChatShell, MainActivity and Page handoff paths.
- Added source-contract assertions for merged/deduplicated URI collection and independent malformed-parcel handling.
- **The station test suite was not executed.** This session has no local repository checkout or Android/JVM build environment. The GitHub connector can read and commit repository files but does not provide a local shell, Gradle, Android SDK/NDK or device. No hosted CI was triggered, in accordance with the project rule.
- No physical Android device/share-sheet validation was performed.

## Integration debt for Agent 11

1. **Lifecycle-safe attachment delivery:** ChatShare starts a worker thread which calls the shared `FilesBridge.readShared(Uri)`. FilesBridge currently exposes no cancellation/completion handle, while the shared `Page` bridge has no destroyed-WebView guard. If the Activity/WebView is destroyed while a provider read is in flight, the shared reader may still attempt to post an attachment event to the old page. This needs a shared contract decision; Agent 03 did not patch shared modules or create a Chat-only copy.
2. **URI permission lifetime:** the current reader consumes granted content URIs immediately and does not persist them. This is appropriate for transient share grants, but needs physical-device coverage for providers that delay reads or revoke access during lifecycle changes. Do not assume a content URI is a filesystem path.
3. **Runtime matrix:** exercise SEND and SEND_MULTIPLE from at least two provider apps, with EXTRA_STREAM only, ClipData only, both populated, duplicate URIs, null/malformed entries, more than ten distinct files, unreadable providers, and activity recreation/backgrounding.

## Not verified

- Actual Java compilation and Gradle tests.
- The full `node tools/check/test_stations.js front/chat` run.
- Android manifest resolution on device, chooser presentation, URI grant lifetime, TalkBack, rotation/recreation, or real provider behavior.
- End-to-end attachment preview, image shrinking, archive/text handling and user-controlled Send on a physical device.

## Status

**PASS WITH LIMITATIONS for the focused source audit and URI collection fix.**  
**Agent 03 mission remains incomplete** until the local station tests and device/lifecycle validation above are performed. This report does not sign off the entire Meridian suite.
