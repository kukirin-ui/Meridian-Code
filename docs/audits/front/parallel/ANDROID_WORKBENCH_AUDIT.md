# Parallel Android workbench audit

Date: 2026-12-16  
Owner: Agent 07 — Parallel Android Workbench Engineer  
PR #42 integration: `integration-audited` at `cf51012b6fe0bca68bc224672b914ab0590a47c9`  
Agent 07 follow-up: [PR #48](https://github.com/kukirin-ui/Meridian-Code/pull/48)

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
- `NetEvidence.poll()` returns cached evidence and performs its measurement off the caller thread. TCP connect is bounded; DNS lookup is not cancellable, so the Agent 07 follow-up enforces one live resolver per process and refuses to spawn additional DNS workers while it remains stuck.
- The API-platform key file is not included in Android backup/data-transfer rules, avoiding restoration of ciphertext without its non-exportable Android Keystore key.
- The Parallel page does not directly call `meshSpeak` / `meshVoiceList`; those remain unused bridge surface rather than a claimed active UI feature.
- No shared station implementation or Core code was modified.

## Validation

- Added `test/androidbridgeaudit-test.js` with source-contract checks for PDF callbacks and bounds, TTS lifecycle, and atomic encrypted-key replacement.
- The 13 source-contract assertions in `androidbridgeaudit-test.js` were executed under Node 22.16 in an isolated source fixture assembled from the integrated branch files.
- Follow-up PR #48 adds and executes `netevidencegate-test.js`: seven source-contract assertions plus a Java 8-target concurrency regression (48 contenders, exactly one gate owner).
- Focused JDK harnesses exercised the AVF Probe decision cases and Core's existing VM grant/revoke caller gate; these were not Gradle/JUnit task executions.
- Full `node tools/check/test_stations.js front/parallel`, Android Java compilation, APK build, Android WebView/Termux interaction and physical-device lifecycle/AVF checks were not run here. No hosted CI was used.

Status: **PARTIAL — SOURCE CHECKS PASS; FULL ANDROID VALIDATION PENDING.**


## Platform gate not signed off

The shared Android VM lab declares `MANAGE_VIRTUAL_MACHINE` and `USE_CUSTOM_VIRTUAL_MACHINE`. Its own `lab/vm/CONTEXT.md` says a sideloaded app does not receive these permissions by default and describes `pm grant` as a development path. The permission grant and AVF start path were not exercised on the target device in this audit. Treat the VM as unavailable unless `VmBridge.probe()` and `VmLab.whyNot()` confirm the required feature and both permissions; this remains with the shared `lab/vm` / Core elevation owners, not ParallelPhone.

The Parallel page does not call `meshSpeak` or `meshVoiceList` directly. The bridge keeps these methods for the shared voice path, but no active Parallel UI voice-selection feature is claimed here.


## Agent 07 follow-up verification — 2026-12-16

### PR #42 review (already integrated)

PR #42 is merged into `integration-audited` as `cf51012b6fe0bca68bc224672b914ab0590a47c9`. Its implementation was reviewed in the merged source; this follow-up does not duplicate those changes.

| Area | Integrated behavior confirmed |
|---|---|
| PDF save/cancel/fail | `ParallelPhone.result` reports `saved`, `cancel`, or `fail` through `window.onPdfSaved` on the WebView UI thread. A null output stream and write/start failure are failures. Cancellation is reported. The page consumes all three states. Only one picker request is pending. |
| PDF input bound | `savePdf` rejects null or more than 65,536 Java characters before constructing the JSONObject. This is a character-count bound, not a strict UTF-8 byte bound. |
| TTS initialization / queue / retry | Initialization occurs on the UI thread; speech requested before readiness is held in `pendingSpeech`; generation numbers discard stale callbacks; failed initialization shuts down and clears the engine so a later call can initialize again. The pending slot is latest-request-wins, not an unbounded FIFO queue. |
| TTS / phone shutdown | `ParallelShell.destroy` calls `ParallelPhone.destroyed()`; that invalidates TTS callbacks, clears pending speech/PDF state, stops and shuts down TTS. `Ears.destroyed()` remains separately invoked. |
| Encrypted platform storage | AES/GCM uses the Android Keystore alias `meridian.platforms`; the persisted file is nonce + ciphertext/tag. Save enforces the 64 KiB load limit including the 12-byte nonce and 16-byte GCM tag, writes a same-directory temporary file, calls `FileDescriptor.sync()`, then uses atomic replacement with a replacement-move fallback. |
| Backup exclusion | Both full-backup and data-extraction rules include only selected shared preferences; `api-platforms.bin` is not included. |
| Termux / Files / Apps / Device | `ParallelPhone` delegates Termux job and setup methods to `TermuxBridge`; file operations and activity results to `FilesBridge`; app lookup/open/settings to `AppsBridge`; clipboard, haptics and keyboard actions to `DeviceBridge`. No competing local implementations were added. |

### Additional Parallel-owned defect fixed: DNS worker accumulation

The merged `NetEvidence` implementation bounded the caller's wait and TCP connect, but `InetAddress.getAllByName()` cannot reliably be cancelled. When a DNS lookup outlived its 3.2-second measurement window, the measurement could finish and a later poll could start another DNS resolver. Repeated stuck lookups could therefore accumulate daemon threads.

This follow-up adds `SingleFlightGate` and applies it only to DNS:
- One process-wide DNS resolver may be active at a time.
- The gate is released when the resolver actually exits, not when the caller's timed wait expires.
- If an earlier lookup is still stuck, a later measurement returns a completed DNS error (`previous DNS lookup is still running`) and still runs its independent bounded TCP probe.
- Thread-start failure releases the gate; no lock is held while waiting.

The change is limited to Parallel-owned `NetEvidence` and a small pure-Java helper. It does not change Core, shared phone services, or the shared VM lab.

### Android VM dependency and actual availability

Parallel's Android VM is a consumer of the shared `lab/vm` and Core privilege operation contracts. This audit documents the dependency only; no file under `lab/vm/` or Core privilege implementation was changed.

1. **Manifest request:** Parallel declares both `android.permission.MANAGE_VIRTUAL_MACHINE` and `android.permission.USE_CUSTOM_VIRTUAL_MACHINE`. A permission not requested by the app cannot be granted to it.
2. **Permission policy:** AOSP defines `MANAGE_VIRTUAL_MACHINE` as `signature|preinstalled|development` and `USE_CUSTOM_VIRTUAL_MACHINE` as `signature|development`. They are not normal runtime permissions granted automatically to a sideloaded app. AOSP documents `adb shell pm grant` as a development/test path; production availability depends on the system image and policy.
3. **Core grant/revoke:** Parallel's page presents an explicit Allow step and a second Grant action. It calls Core's typed `vm.grant` / `vm.revoke` operations with no caller-supplied command or permission string. Core's `Ops.command` accepts these operations only when the caller package is exactly `com.meridian.parallel`; the fixed grant command names both permissions. The existing `OpsTest.onlyParallelIsGivenItsTwoVmPermissions` covers this caller restriction.
4. **Runtime AVF probe:** `AvfProbe.read()` checks Android API level, `android.software.virtualization_framework`, `VirtualMachineManager`, capabilities and both permission grants. `Probe.decide()` requires API 34+, the feature, a usable manager, the non-protected-VM capability and both grants. The lab uses a non-protected custom image (`setProtectedVm(false))); protected-VM capability alone is not enough. `VmBridge.start()` and `AvfHypervisor.boot()` both re-check the probe before starting.
5. **Actual device status:** **UNKNOWN / NOT PROBED in this audit.** No Android device or ADB connection was available, so neither the two permission grants nor `VirtualMachineManager`, non-protected capability, AVF service start or a real guest boot were observed. Do not mark AVF available from the SoC, Android version or manifest declarations alone. The app's live `MeridianVm.probe()` report is the device-specific gate.

AOSP's AVF API starts at API 34 and is optional on devices; its documented detection is the system feature and a non-null `VirtualMachineManager`, followed by capability inspection. The framework reference implementation is ARM64-focused, but ARM64 hardware alone does not establish that an OEM image exposes AVF. References: [AVF overview](https://source.android.com/docs/core/virtualization), [AOSP AVF permission declarations](https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/heads/main/android/android.system.virtualmachine.res/AndroidManifest.xml), and [AOSP framework virtualization README](https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/heads/main/libs/framework-virtualization/README.md).

### Integration debt for the shared Core owner (Agent 11)

- In the current Core `Ops.java`, `vm.revoke` separates its two `pm revoke` calls with semicolons and then always runs `echo NOW=revoked`. A failed revoke can therefore still produce a successful final shell exit / misleading marker. The page's fresh AVF probe remains the source of truth for whether the permissions were actually removed. This is a Core-owned issue; it is recorded here and deliberately not changed by Agent 07.
- `vm.grant` uses `&&`, so a failure of the second grant can leave the first permission granted. The follow-up should preserve explicit user consent and report partial state from the probe rather than silently assuming both grants succeeded.
- Agent 07 must not modify `lab/vm`, `phone/elevation/Ops`, or Core privilege arbitration to address these items.

### Follow-up validation actually executed

- **PASS:** the merged `front/parallel/test/androidbridgeaudit-test.js` ran under Node 22.16 in an isolated fixture assembled from the current branch's Android source sections: 13/13 source-contract assertions.
- **PASS:** 18 additional source assertions against the fetched `integration-audited` files, covering the 13 PDF/TTS/storage checks plus Termux, Files, Apps, Device and bridge registration.
- **PASS:** all 13 cancellation assertions from `plancancel-test.js` were executed against the integrated `front/parallel/web/index.html`; Stop captures/cancels the active job, queued steps are marked not run, and delayed danger-confirmation, automatic Fix and verification callbacks check the cancellation token.
- **PASS:** 15 Android VM dependency assertions were executed against the exact integrated manifest, ParallelShell, AvfProbe, Probe, VmBridge, AvfHypervisor, Lab, VM page, Core Ops and OpsTest sources. A repeatable `androidvmcontract-test.js` was added to the Parallel station test folder; it reads these contracts without modifying their owners.
- **PASS:** new `front/parallel/test/netevidencegate-test.js` ran locally; its 8 source-contract checks passed and it compiled/executed `SingleFlightGateTest` with `javac --release 8` / Java 21. The Java test exercised 48 concurrent callers and observed exactly one gate owner, release and reacquisition.
- **PASS WITH LIMITATION:** `NetEvidence.java` plus `SingleFlightGate.java` compiled at Java 8 language level against minimal Android API stubs. This checks Java syntax/type integration only; it is not an Android SDK (`android.jar`) compile.
- **PASS WITH LIMITATION:** focused Java 8-target harnesses exercised the checked-in AVF `Probe` decision cases (3) and the exact Core `vm.grant` / `vm.revoke` caller/argument assertions from `OpsTest` (1). These were standalone JDK harnesses, not Gradle/JUnit task executions.
- **NOT RUN:** `node tools/check/test_stations.js front/parallel` (no local repository checkout or full station dependency tree); Android compilation / APK assembly (no Gradle, Android SDK `android.jar`, or D8 in this runtime); device WebView, Termux, PDF picker, TTS, Keystore, atomic-move and AVF guest tests (no connected Android device / ADB).
- Hosted CI was not triggered, per the no-CI-minutes rule.

