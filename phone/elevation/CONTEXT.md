# Elevation

Shell rights for the family without root, the way Shizuku does it, inside Core.

- Kind: service · state: built · after: kernel/tasks, kernel/facts · web after: bus/ports, kernel/clock
- Core pairs with the phone's own wireless debugging once (Android 11+: the pairing code, SPAKE2 through BoringSSL in
  `libmeridian_spake2.so`, built by `tools/build/build-spake2.sh` from the pin in `tools/build/natives.json`), keeps its ADB key (AdbKeyStore), connects and starts a helper process as the shell user
  (HelperStarter); the helper answers on a local socket with a token (ElevationServer, TokenCheck). Wi-Fi may be off once
  it runs; after a reboot it is started again while wireless debugging is on.
- Family apps bind to ElevationService (IElevationService.aidl, guarded by the signature permission
  com.meridian.permission.ELEVATION): runOp (a typed operation from the catalog, meridian.phone.elevation.Ops/Scripts),
  runConfirmed (a command the user approved in the app's own native dialog), forceStop, dumpsys, setGameMode, settingsPut,
  setPriority; runCommand is for Core itself only. Every call is logged (CommandLog). The shell user cannot set CPU or GPU clocks.
- Binder caller package identity must be unambiguous: ElevationService rejects a UID that maps to zero or multiple package names rather than trusting the first element returned by PackageManager.
- src/main/java: the parts with no Android (DebugPortPolicy, LinkFailure, LinkTokens, BinderState, AppPriority, TokenCheck,
  ShellStreams, Spake2Role, CallerIdentity), tested on the JVM with their old tests. src/android: the rest, libadb-android
  (io.github.muntashirakon.adb, third-party, conf/third_party), the AIDL and the native code.
- Android libraries it needs (station.json "android"): androidx.annotation, Bouncy Castle, Conscrypt, BoringSSL (prefab).

Moved unchanged from Clean-Meridian's Core elevation module (apps/core/android/elevation) and its third_party notices.

## SurfaceFlinger typed operations

- `sf.timestats.enable`, `sf.timestats.dump` and `sf.timestats.disable` are fixed, no-argument catalog operations. They expose only the documented capture lifecycle; callers cannot supply shell text or flags.
- `ScriptsTest` includes each operation in the full catalog sample map and shell-syntax validation.

## Pairing lifecycle and secret cleanup

- `PairingSession` is one-shot and owns its mDNS listener; the shared `AdbMdns` owns the Wi-Fi multicast lock for every discovery client and releases it on stop/failure. PairingSession can be cancelled while discovering or while the pairing socket is active. A JVM-testable `PairingOutcome` serializes cancellation, failure and success; a cancellation that wins before socket completion suppresses `onPaired`.
- `Elevation` invalidates queued pair requests when the owner cancels, disconnects, forgets or starts a reconnect. `AbsAdbConnectionManager` uses a pairing epoch so a cancellation that arrives before socket registration cannot be lost.
- `PairingConnectionCtx.close()` is idempotent, closes the raw/TLS sockets and streams, destroys the SPAKE2 context, and wipes the password, TLS exporter, derived key input, SPAKE2 messages and peer-info buffers.
- `PairingAuthCtx` destroys native contexts when construction fails and wipes Java key/message buffers. The JNI layer cleanses password/message inputs and stack key/message outputs on every return path.
- `AdbMdns` reports discovery start failures and stops a late-started listener if cancellation won the race.
- JVM state-machine regression: `PairingOutcomeTest`; source-contract regression: `node tools/check/test_stations.js phone/elevation` (`pairing-lifecycle-test.js`). Android socket/mDNS behavior still needs a device run.
- The shared ADB manager observes asynchronous NSD start failures for both TLS-connect and TCP discovery; it only fails early when both routes fail and always stops both discovery listeners.

## Caller identity boundary

- `ElevationService.enforce()` first checks the family signature permission, then resolves the Binder UID through `CallerIdentity.requireUniquePackage`.
- A UID with no package, a blank package entry, or multiple packages is rejected. This avoids treating the order of `getPackagesForUid()` as a security boundary for operations such as `vm.grant`.
- JVM regression coverage: `CallerIdentityTest`.


## Caller authority

The raw Binder methods (runCommand, forceStop, dumpsys, setGameMode, settingsPut, setPriority) are Core-UID-only. Family apps use the typed `runOp` surface with per-operation caller policy, or `runConfirmed` through CoreAsync's native one-shot confirmation dialog. Sysfs controls and VM cache dropping are limited to Core, Gaming and Parallel. The script catalog is caller-scoped: tuning to Gaming/Parallel, isolate/recording/game/display to Gaming, and doctor/app-stop/package-install/log collection to Parallel.
