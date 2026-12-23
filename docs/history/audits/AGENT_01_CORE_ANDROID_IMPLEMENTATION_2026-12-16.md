# Agent 01 — Core Android implementation note

**Date:** 2026-12-16  
**Repository:** `kukirin-ui/Meridian-Code`  
**Original base:** `integration-audited` at `feb7bea2533b650aee93b47cc39ed1eddb88c257`  
**Latest integration sync:** `integration-audited` at `cf51012b6fe0bca68bc224672b914ab0590a47c9` (merged into the work branch by ordinary merge commit `17b3d4f7f8429a5298008384369983345ec3ecfd`; no force-push)  
**Work branch:** `engineering/core-android-bridge-hardening`

## Scope

This focused change is limited to the Core-owned Android host, its station test, and the implementation note:

- `front/core/src/android/java/com/meridian/core/CoreActivity.java`
- `front/core/src/android/java/com/meridian/core/PairNotify.java`
- `front/core/src/android/java/com/meridian/core/AuroraWidget.java`
- `front/core/test/bridge-contract-test.js`
- `docs/audits/AGENT_01_CORE_ANDROID_IMPLEMENTATION_2026-12-16.md`

No shared capability module, port contract, database, provider, or other app was modified.

## Verified finding and repair

The `MeridianCore` JavaScript interface accepts method names, JSON argument strings, and callback names from the WebView. Before this change, the bridge had no explicit size bound for method/argument strings, and the callback validation had no maximum length. The theme route had its own payload limit, but the general bridge parsed the supplied JSON before any global input-size check.

Two additional minimum-SDK compatibility defects were found during the Android source audit:

- `PairNotify` used the API 33 three-argument `Context.registerReceiver` overload unconditionally, although Core declares minSdk 26. On Android 8–12 this can fail with a missing-method linkage error, leaving the RemoteInput pairing flow without a registered receiver. Registration now uses `RECEIVER_NOT_EXPORTED` on API 33+ and the older four-argument overload protected by Core's signature-level `com.meridian.permission.CORE` permission on API 26–32. A registration failure is logged and surfaced to the owner rather than silently proceeding.
- `core.info` called `PackageInfo.getLongVersionCode()` unconditionally, although that method was added in API 28. It now uses the long accessor on API 28+ and the legacy `versionCode` field on API 26–27.
- `CoreActivity` stored the Activity-capturing pairing callback in `PairNotify.listener`, a static field, without clearing it when the Activity was destroyed. The Activity now owns the listener and clears only its own listener on destroy. If Settings cannot be launched automatically, the listener remains active so the owner can open Settings manually and still receive the pairing result.

The remaining Core-owned Android component review found that `AuroraWidget` hardcoded model port `8080`, despite `docs/OWNERSHIP.md` assigning port topology to `bus/ports` and the generated `Ports` registry. The widget now resolves the `main` server through `Ports.named("main")`; the station contract test checks that the widget imports and uses the generated registry and contains no numeric `MAIN_PORT` literal.

The pairing notification path also silently swallowed `NotificationManager.notify()` failures. Core could open Wireless debugging even when app notifications or the Pairing notification channel had been disabled, leaving the user with no RemoteInput field for the six-digit code. `PairNotify.show()` now reports success/failure, checks app-level notification availability and the Pairing channel's importance, logs delivery failures, and makes `PairNotify.start()` stop before opening Settings when the notification cannot be shown.

A final lifecycle pass also found that a JavaScript bridge call could race with `onDestroy()`: the Activity shuts down its executors before destroying the WebView, so a late `start()` could submit to a closed executor and throw `RejectedExecutionException` on the bridge thread. The bridge now refuses new calls once the Activity is finishing/destroyed and turns executor rejection into a bounded callback error.

The Core-owned bridge now:

- limits method identifiers to 128 characters and a conservative identifier grammar;
- limits serialized arguments to 131,072 characters, checking the bound before JSON parsing;
- limits callback identifiers to 64 characters and the existing safe identifier grammar;
- returns bounded-input errors through the asynchronous callback when the callback identifier itself is valid;
- retains `JSONObject.quote` when returning data to JavaScript.

The argument ceiling is 131,072 Java UTF-16 code units (the MAX_BRIDGE_ARGS_CHARS contract), leaving room for the theme route's payload and JSON envelope. This is a character-unit ceiling, not a byte-accurate UTF-8 limit.

## WebView hardening

Core continues to allow local file access because the current asset-loading path requires it. It now explicitly disables file-URL access to other file origins and universal access from file URLs, rejects mixed content, disables JavaScript-created windows and multiple-window support, and enables Safe Browsing. Existing navigation continues through the shared `LinkGuard`, and existing asset requests continue through `AssetOrigin`.

## Test added

`front/core/test/bridge-contract-test.js` is discovered by the repository's existing `tools/check/test_stations.js` runner. It checks that:

- bridge input bounds and identifier grammars are present;
- argument bounds are applied before JSON parsing;
- asynchronous validation failures are returned through the callback;
- callback payloads remain JSON-string escaped;
- the Aurora home-screen widget resolves its main model port from generated `Ports` topology rather than hardcoding a port number;
- widget refresh finishes its asynchronous broadcast on every path, uses immutable activity PendingIntents and package-scoped refresh broadcasts;
- Aurora tile launch uses the Android 14 PendingIntent overload, unlocks when needed, and preserves the documented host/fallback order;
- all intended WebView hardening settings remain enabled;
- package-version access remains compatible with API 26–27;
- pairing receiver registration selects the correct API overload, verifies the manifest's signature-permission declaration/grant, and keeps the pre-33 receiver behind that permission;
- pairing refuses to open Settings when app notifications or the Pairing channel are blocked, and logs notification delivery failures;
- CoreApp starts the composition root in attachBaseContext, installs the existing Ledger/write gate and delegates mind.* to MindApi without creating a second knowledge store;
- Termux connection requires the bounded echo MERIDIAN_OK RUN_COMMAND handshake, and the shared TermuxDone result is written through Core's tlm.work.core record;
- Elevation Binder enforces the signature permission and restricts raw runCommand to Core's own UID; family operations use typed or explicitly confirmed paths;
- SPAKE2 pairing uses the existing mDNS/ADB path and BoringSSL JNI, with tests for normal native-context and secret-buffer cleanup;
- every literal Core page call/start method has a matching native switch route, and every directly started method is listed in isLong().
- the static pairing callback no longer retains a destroyed CoreActivity, while manual Settings fallback keeps its result callback active;
- bridge calls are rejected during Activity teardown, and executor shutdown races return a safe error instead of escaping the bridge thread.

## Composition, Termux, elevation and SPAKE2 audit

The system-path review was performed against the current branch after the latest integration merge. These shared sources were inspected, not modified:

- **Core composition root:** CoreApp.attachBaseContext() calls watchdog() and wire() before onCreate(). wire() installs the existing Ledger and Survival write gate before dependent APIs, delegates the mind.* family route to MindApi.handle, and builds the mirror from the existing Mind/Library and Ledger sources. onCreate() initializes the existing MemoryGovernor and Caretaker. No second Knowledge Tree, Mind database, card store or Trust Ledger was introduced.
- **Termux handshake:** MeridianSetup.connectionCheck() first checks installation and RUN_COMMAND permission, then sends echo MERIDIAN_OK through the existing Core WorkService with a 45-second bound. It reports connected only when the marker comes back; package presence or permission alone is insufficient. TermuxRunner uses the shared RunCommand action/path/argument constants and a mutable result PendingIntent; TermuxDone decodes both result bundle forms and writes the result back through Core's existing tlm.work.core record. No second Termux runner was added.
- **Elevation boundary:** the manifest protects ElevationService with the signature-level com.meridian.permission.ELEVATION; the Binder entry points enforce that permission. Raw runCommand is restricted to Core's own UID, while other family callers use typed operations or explicitly confirmed commands. The helper's loopback protocol checks its one-time token using constant-time byte comparison. The existing typed Ops policy remains the command gate. This is a source audit, not a live privilege-escalation/device test.
- **SPAKE2:** the existing ADB pairing path validates the six-digit code, discovers the TLS pairing service through mDNS, delegates to AdbConnectionManager, and reaches the BoringSSL JNI-backed Spake2Context. Normal connection cleanup destroys the PairingAuthCtx, clears its derived secret buffer and frees the native SPAKE2 handle. The audit found one failure-path cleanup gap recorded below for the shared owner.
- **API 26:** Core's own API-33 receiver registration and API-28 version-code calls are guarded; the API-26–32 receiver path uses the older registration overload protected by the signature permission. Core's notification-channel APIs and WebView Safe Browsing setting are available from the declared minSdk 26. This conclusion is source-level only; no API 26 runtime was available.

The contract test now also checks CoreApp composition, the real Termux RUN_COMMAND handshake/result route, Elevation Binder restrictions, SPAKE2 lifecycle contracts, and the `net.probe` long-running classification. Those assertions read shared-module sources but do not modify or duplicate them.

## Validation boundary

The supplied `Gazda` source archive was not present in the conversation file surface, and no local Git checkout was mounted. Node v22.16 is available, but the repository's station runner could not be run without the checkout and its dependent station files. I independently executed 37 source-contract assertions against fetched Java and test files before the widget topology fix; all 37 passed. After the widget change, I confirmed that generated `Ports.named("main")` resolves to the declared main model server and that `AuroraWidget` uses that lookup. A further 22 source-contract checks passed for pairing notification-permission/channel availability, receiver registration, widget lifecycle/PendingIntents, Aurora routing and Quick Settings tile security. The expanded system-path audit then passed 30 additional source-contract assertions against the live branch for CoreApp composition, Termux RUN_COMMAND/TermuxDone, Elevation Binder restrictions, SPAKE2 JNI and pairing cleanup. A subsequent nine-check follow-up confirmed Agent 02's PR #45 Network panel uses start("net.probe") with pending/error/retry states, CoreActivity retains the native net.probe route, isLong() classifies it as worker-only, the synchronous call rejects it, and the checked-in contract assertion protects this classification. The current checked-in bridge contract test was parsed successfully by the available JavaScript parser; `node --check` also passed on the mounted `/mnt/data/bridge-contract-test.js`, but that mounted copy is not byte-identical to the latest branch blob and is not represented as a run of the current test file. I also checked all 13 manifest resource references (none missing), all 20 declared component classes including the activity-alias target (none missing), and English/Croatian strings (140/139; only the intentionally non-translatable support-mail string is absent from Croatian). All 47 literal bridge methods used at direct Core page call/start sites have matching native routes (27 synchronous call methods and 20 asynchronous start methods), and all 20 start methods are classified for asynchronous dispatch. The separate Agent 02 PR #45 frontend update introduces the additional asynchronous `net.probe` call; Agent 01 now classifies that route as long-running, and the contract test asserts it explicitly. The checked-in station test itself was **not executed**. Gradle, Android SDK/NDK, adb, aapt2 and d8 are unavailable; `javac` alone cannot compile this Android source without Android and project dependency classes. No Java unit tests, APK build, emulator run, phone install, permission-flow test or physical-device result is claimed. No hosted CI was triggered or relied upon, in accordance with the project rule.

The next local validation should run:

```sh
node tools/check/test_stations.js front/core
sh tools/build/build-core.sh
```

The owner separately handles the Termux/Android build workflow. The bridge hardening does not change public method names or shared contracts.

## Integration debt for Agent 11

The following cross-owner issues are for Agent 11 to place in the shared Integration Debt Register and coordinate with the relevant owners:

1. **Network probe dispatch was completed after Agent 02's frontend follow-up.** Agent 02's PR #45 changes the Network panel to `MeridianCore.start("net.probe")` with pending/result/error and retry states. Agent 01 has now added `net.probe` to `CoreActivity.isLong()`, so synchronous `call("net.probe")` is rejected consistently and the asynchronous bridge routes it to the worker executor. The station contract test explicitly protects this classification. The frontend change is still on PR #45 until merged; the shared `CoreVpn.probe()` implementation remains untouched.

2. **Wireless-debugging mDNS may miss multicast on older Android releases.** `PairingSession` creates `AdbMdns`, which calls `NsdManager.discoverServices`; neither `PairingSession`, `AdbMdns`, nor `Elevation` acquires a `WifiManager.MulticastLock`. Core declares `CHANGE_WIFI_MULTICAST_STATE`, but no lock acquisition/release was found in the pairing path. Android's NsdManager guidance says devices before T extensions 7 (Android 12 and below, plus some Android 13 devices) require an app-managed multicast lock to receive mDNS packets. The shared `phone/elevation` owner should acquire it only for the discovery window and release it in a `finally` path on success, timeout, failure, and cancellation. Reference: https://developer.android.com/reference/android/net/nsd/NsdManager

3. **PairingSession does not close its worker executor or guarantee discovery cleanup.** `PairingSession` creates a `newSingleThreadExecutor()`; its `cancel()` method calls `shutdownNow()`, but `Elevation.pair()` creates and stores each session without invoking `cancel()` after completion or before replacing it. Also, `discovery.stop()` is called only after the latch wait returns normally, not from `finally`. Repeated pairing attempts can therefore leave idle executor threads alive, and exceptional/interrupted paths can leave discovery active. The shared `phone/elevation` owner should close the session executor and stop mDNS discovery deterministically, then clear/cancel any previous session before replacing it. Agent 01 did not modify shared `phone/elevation` code.

4. **SPAKE2 native context can leak on factory-construction failure.** PairingAuthCtx.createAlice() and createBob() allocate a Spake2Context before constructing PairingAuthCtx, but their IllegalArgumentException | IllegalStateException catch blocks return null without destroying the allocated context. If generateMessage() fails during construction, the native SPAKE2 handle is not released through Spake2Context.destroy(). The shared phone/elevation owner should destroy the context in each factory failure path and add a focused regression test. This is outside Agent 01 ownership and was not changed.


The 128 KiB argument ceiling is a Core bridge policy; if another first-party Core page operation later needs a larger serialized payload, it must be reviewed deliberately rather than silently bypassing the bound.

## Status

**PASS WITH LIMITATIONS** for the focused source change only, pending execution of the new station test and Android compilation. This is not a claim that the full Core Android mission or Meridian Suite is complete.
