# Elevation pairing lifecycle audit — 2026-12-17

## Scope and ownership

- Pairing UI/notification lifecycle: `phone/elevation/src/android/java/com/meridian/core/elevation/Elevation.java` and `PairNotify`.
- One-shot discovery/session: `PairingSession`.
- Wi-Fi multicast ownership and Android NSD callbacks: `AdbMdns`.
- ADB identity, pairing epoch and active socket cancellation: `AbsAdbConnectionManager`.
- SPAKE2/TLS buffers and socket ownership: `PairingConnectionCtx`, `PairingAuthCtx`, JNI native context.
- This is a source-level audit. No physical Android wireless-debugging session is claimed.

## Confirmed race repaired

`PairingSession.succeed()` previously accepted the success transition whenever the terminal flag was clear, without checking whether cancellation had already won. A narrow interleaving was possible:

1. `manager.pair(...)` returned.
2. The owner cancelled the session before the worker called `succeed()`.
3. `cancel()` set the cancellation flag and closed discovery/active pairing.
4. `succeed()` could still set `paired=true`.
5. The worker's `finally` block could invoke `onPaired()` after cancellation.

This could make the Elevation owner persist or display a pairing result after the user cancelled.

## Repair

- Added `PairingOutcome`, a small synchronized terminal-state gate with mutually exclusive cancel/fail/succeed transitions.
- Replaced independent `cancelled`, `terminal` and `paired` flags in `PairingSession` with that gate.
- `succeed()` now returns unless the success transition wins; it cannot win after cancellation or failure.
- The discovered callback is serialized with cancellation under the session lifecycle lock, preventing a queued discovery notification from being delivered after cancellation won.
- The worker's `finally` still stops its owned mDNS discovery and shuts down its one-shot executor.
- Added a JVM regression test with 500 cancel-versus-success races and a source-contract test for the PairingSession → AdbMdns → NSD → manager epoch/socket chain.
- Updated Elevation context/rules to make the invariant explicit.

## Existing lifecycle protections re-verified

- `Elevation` invalidates queued requests using its request identifier when the owner cancels, disconnects, forgets or reconnects.
- `PairingSession` captures the manager's pairing epoch and owns one mDNS listener.
- `AbsAdbConnectionManager.cancelPairing()` increments the epoch and closes the active pairing client without waiting for the pairing lock.
- `AdbMdns` owns the multicast lock and releases it on normal stop, start failure, discovery failure, stop callback and late start after cancellation.
- `PairingConnectionCtx.close()` and `PairingAuthCtx` retain their existing idempotent close/secret-cleansing behavior.

## Validation boundary

- JavaScript source-contract patterns were checked against the current branch source.
- The 500-iteration JVM race test is added but was not run because no Gradle executable/current checkout is available in this environment.
- GitHub Actions for this repository currently ends in `startup_failure` with zero jobs. No CI pass is claimed.
- Android NSD, multicast behavior, TLS pairing and physical-device cancellation remain device-test requirements.
