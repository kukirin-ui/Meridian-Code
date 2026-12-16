# Parallel Android workbench audit

Date: 2026-12-16  
Owner: Agent 07 — Parallel Android Workbench Engineer  
Branch: `agent-07/parallel-android-workbench-audit-20261216`

## Scope reviewed

- `ParallelPhone` WebView bridge and shared-station delegation.
- `ParallelShell` attach/resume/pause/destroy lifecycle.
- Termux job and file bridges, app/device actions, system readers, network evidence, encrypted API-platform storage, PDF export and TTS.
- Parallel Android manifest permissions, backup/data-extraction rules and app ownership metadata.

## Findings and changes

1. **PDF export completion was not reported to the page.** The page already defines `window.onPdfSaved`, but the Android result handler silently discarded cancellation, write failure and success. The bridge now reports `saved`, `cancel` or `fail` on the WebView UI thread, handles a null output stream as failure, logs write failures, caps input before JSON parsing and permits only one pending document-picker request.
2. **TTS held an Activity-owned service without a destroy path.** `ParallelShell.destroy` now calls `ParallelPhone.destroyed()`; that method invalidates stale initialization callbacks, clears pending speech/PDF state, stops and shuts down TextToSpeech. Speech requested while initialization is pending is queued; failed initialization releases the engine so a later request can retry.
3. **Encrypted platform-key persistence could truncate the previous file.** `Platforms.save` now enforces the same 64 KiB total-file limit that `load` accepts (UTF-8 bytes plus the 12-byte nonce and 16-byte GCM tag), writes and syncs a same-directory temporary file, then replaces the target with an atomic move where supported and a replacement-move fallback otherwise.

## Existing boundaries confirmed

- Parallel delegates Termux, files, apps, device actions, page fetch, voice capture, system and battery reads to their owning shared stations.
- `NetEvidence.poll()` returns cached evidence and performs bounded DNS/TCP work on daemon workers; it does not run Termux commands or claim a full network scan.
- The API-platform key file is not included in Android backup/data-transfer rules, avoiding restoration of ciphertext without its non-exportable Android Keystore key.
- The Parallel page does not directly call `meshSpeak` / `meshVoiceList`; those remain unused bridge surface rather than a claimed active UI feature.
- No shared station implementation or Core code was modified.

## Validation

- Added `test/androidbridgeaudit-test.js` with source-contract checks for PDF callbacks and bounds, TTS lifecycle, and atomic encrypted-key replacement.
- The same 13 source-contract assertions were checked against the live branch content in the available runtime.
- Full Parallel station tests, Java/Gradle compilation, APK build, Android WebView/Termux interaction and physical-device lifecycle checks were not run here. No hosted CI was used.

Status: **PASS WITH LIMITATIONS** for the focused Android bridge changes. Final build and device validation remain with the owner.


## Platform gate not signed off

The shared Android VM lab declares `MANAGE_VIRTUAL_MACHINE` and `USE_CUSTOM_VIRTUAL_MACHINE`. Its own `lab/vm/CONTEXT.md` says a sideloaded app does not receive these permissions by default and describes `pm grant` as a development path. The permission grant and AVF start path were not exercised on the target device in this audit. Treat the VM as unavailable unless `VmBridge.probe()` and `VmLab.whyNot()` confirm the required feature and both permissions; this remains with the shared `lab/vm` / Core elevation owners, not ParallelPhone.

The Parallel page does not call `meshSpeak` or `meshVoiceList` directly. The bridge keeps these methods for the shared voice path, but no active Parallel UI voice-selection feature is claimed here.
