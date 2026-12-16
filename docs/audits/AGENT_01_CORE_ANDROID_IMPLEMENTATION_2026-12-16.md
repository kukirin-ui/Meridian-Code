# Agent 01 — Core Android implementation note

**Date:** 2026-12-16  
**Repository:** `kukirin-ui/Meridian-Code`  
**Original base:** `integration-audited` at `feb7bea2533b650aee93b47cc39ed1eddb88c257`  
**Latest integration sync:** `integration-audited` at `6224c0cc62656838cffdbc3966b5fa4d06884699` (merged into the work branch without force-pushing)  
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

The argument bound is 128 KiB so a theme payload at the existing 64 KiB route limit can still fit with its JSON envelope.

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
- the static pairing callback no longer retains a destroyed CoreActivity, while manual Settings fallback keeps its result callback active;
- bridge calls are rejected during Activity teardown, and executor shutdown races return a safe error instead of escaping the bridge thread.

## Validation boundary

The supplied `Gazda` source archive was not present in the conversation file surface, and no local Git checkout was mounted. The repository's Node test runner and Android build therefore could not be executed against a full checkout in this session. I independently executed 37 source-contract assertions against the branch's fetched Java and test files before the widget topology fix; all 37 passed. After the widget change, I separately confirmed that generated `Ports.named("main")` resolves to the declared main model server and that `AuroraWidget` uses that lookup. A further 22 source-contract checks passed for the pairing notification-permission and notification-channel availability gates, API-specific receiver registration, widget asynchronous completion and PendingIntent flags, Aurora host ordering/fallback, and Quick Settings tile security. I also checked all 13 resource references found in the Android manifest (none missing), all 20 declared component classes (including the activity-alias target; none missing), and the English/Croatian string sets (140/139, with only the deliberately non-translatable support-mail string absent from Croatian). The 38 literal bridge methods used at direct Core page call/start sites all have matching native routes, and the 14 directly started long routes are classified for asynchronous dispatch. `node --check` passed on an exact local copy of the test revision before the final notification assertions; the added notification assertions were separately syntax-checked as a JavaScript snippet. The last subsequent test edit changed only the console summary string. The checked-in Node test itself was **not run by the repository runner**. No Java compilation, APK build, emulator run, phone install, permission-flow test, or physical-device result is claimed.

The next local validation should run:

```sh
node tools/check/test_stations.js front/core
sh tools/build/build-core.sh
```

The owner separately handles the Termux/Android build workflow. The bridge hardening does not change public method names or shared contracts.

## Integration debt for Agent 11

The following cross-owner issues are for Agent 11 to place in the shared Integration Debt Register and coordinate with the relevant owners:

1. **Network panel blocks the WebView bridge.** `front/core/web/core-page.js` renders the Network panel through `drawValues("net.probe")`, which uses synchronous `MeridianCore.call`. The shared `CoreVpn.probe()` opens a socket to `1.1.1.1:443` with a 3-second connect timeout. This can hold the page's JavaScript execution for up to that timeout. Agent 02 should move the Network panel to the existing asynchronous `start` bridge path; Agent 01 can then classify `net.probe` as long-running and dispatch it off the general page executor. This agent did not modify the frontend or shared `phone/net-switch` implementation.

2. **Wireless-debugging mDNS may miss multicast on older Android releases.** `PairingSession` creates `AdbMdns`, which calls `NsdManager.discoverServices`; neither `PairingSession`, `AdbMdns`, nor `Elevation` acquires a `WifiManager.MulticastLock`. Core declares `CHANGE_WIFI_MULTICAST_STATE`, but no lock acquisition/release was found in the pairing path. Android's NsdManager guidance says devices before T extensions 7 (Android 12 and below, plus some Android 13 devices) require an app-managed multicast lock to receive mDNS packets. The shared `phone/elevation` owner should acquire it only for the discovery window and release it in a `finally` path on success, timeout, failure, and cancellation. Reference: https://developer.android.com/reference/android/net/nsd/NsdManager

3. **PairingSession does not close its worker executor or guarantee discovery cleanup.** `PairingSession` creates a `newSingleThreadExecutor()`; its `cancel()` method calls `shutdownNow()`, but `Elevation.pair()` creates and stores each session without invoking `cancel()` after completion or before replacing it. Also, `discovery.stop()` is called only after the latch wait returns normally, not from `finally`. Repeated pairing attempts can therefore leave idle executor threads alive, and exceptional/interrupted paths can leave discovery active. The shared `phone/elevation` owner should close the session executor and stop mDNS discovery deterministically, then clear/cancel any previous session before replacing it. Agent 01 did not modify shared `phone/elevation` code.

The 128 KiB argument ceiling is a Core bridge policy; if another first-party Core page operation later needs a larger serialized payload, it must be reviewed deliberately rather than silently bypassing the bound.

## Status

**PASS WITH LIMITATIONS** for the focused source change only, pending execution of the new station test and Android compilation. This is not a claim that the full Core Android mission or Meridian Suite is complete.
