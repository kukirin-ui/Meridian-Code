# Agent 03 Chat Android follow-up — 2026-12-16

## Scope and baseline

- Repository: `kukirin-ui/Meridian-Code`
- Base: `integration-audited`
- Agent 03 PR #37 is confirmed merged. Merge commit: `01a0aac4414abfefc288c83ac45feb09152e4b3b`.
- This follow-up changes Chat-owned files only. Shared Shell, Files, and other shared modules are not modified.

## Finding fixed

**Share intent can be lost when a warm `onNewIntent` arrives before Chat's WebView page is ready.**

`MainActivity.onNewIntent` forwards the new intent to `ChatShell.newIntent`, which called `ChatShare.deliver()` immediately. During initial WebView startup, `window.__meridianEvent` may not yet be installed. `Page.event` posts JavaScript that then becomes a no-op, while `ChatShare.deliver()` changes the Activity intent action to `ACTION_MAIN`. The later JavaScript `MeridianShare.ready()` callback can no longer recover the share.

The Chat-owned fix introduces a UI-thread `pageReady` gate. `ready()` marks the page ready and attempts delivery; calls from `newIntent` before readiness leave the Activity intent untouched. Once the page is ready, the existing delivery path runs and consumes the intent exactly once.

## Existing behavior reviewed

- Manifest exposes `SEND` for text/plain, image/* and */*, and `SEND_MULTIPLE` for image/* and */*.
- Cold-start delivery is initiated by `MeridianShare.ready()` after the Chat page startup sequence.
- Warm delivery is forwarded by `ChatShell.newIntent` after `MainActivity.setIntent`.
- `ChatShare` reads text and subject as `CharSequence`, merges `EXTRA_STREAM` and `ClipData`, deduplicates URIs, caps files at ten, and accepts only content URIs with provider authority.
- The Chat page handles `share-text` and `attach-picked` events. Existing page tests cover draft insertion, no auto-send, Ask Aurora routing, file-count messaging and manifest/source contracts.

## Shared integration debt — intentionally not changed

1. `FilesBridge.read` forwards provider exception messages to page events. Normalize provider errors before exposing them to JavaScript.
2. `Page.call` has no destroyed-WebView/lifecycle guard; a background attachment read can complete after Activity destruction and post to the stale page.
3. `FilesBridge.readShared` has no cancellation/completion handle. A Chat-only cancellation wrapper cannot reliably cancel provider I/O or prevent the shared Page from posting its completion.
4. Real provider URI-grant lifetime and Activity recreation need device coverage.

## Validation

- Source-level regression assertion added to `front/chat/test/sharetest.js` for the ready gate.
- The actual repository command `node tools/check/test_stations.js front/chat` was **not run** in this execution: the runtime has no local repository checkout and the GitHub connector exposes file/PR operations, not a local worktree or command runner.
- No actual Android SDK compilation, manifest resolution, emulator, or physical-device share test was run.
- Existing GitHub Actions status for the Agent 03 merge commit has no status checks; the associated push workflow run ended in `startup_failure`. No new hosted CI was triggered.

## Status

**Code fix prepared; full verification remains BLOCKED.** The new ready-gate source assertion must pass in the real Chat station test run. Android framework/provider and lifecycle behavior still require SDK/device validation. This PR must remain unmerged until those checks are completed.
