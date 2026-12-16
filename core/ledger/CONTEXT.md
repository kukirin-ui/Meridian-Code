# Trust Ledger

Every trust decision is appended as a sealed record chained to the previous record. Records are not edited or deleted; a correction is a new record. The whole chain can be checked, or only records added since the previous successful full check.

- Kind: store · state: built
- Dependencies: `library/mind`, `kernel/db` (see `station.json`).

## Implementation

- `Ledger` owns record creation, field limits, canonical serialization, SHA-256 seals and whole/incremental verification.
- `DbRows` adapts the shared Mind database's `trust` table to the `Ledger.Rows` interface.
- `LedgerApi` exposes the ledger to Core's Android composition root.
- Tests use an in-memory `Rows` implementation; the Android path uses the shared database.

The record fields are shortened to their documented limits before sealing. The canonical representation matches Android `org.json` output so existing on-device chains remain verifiable.

## Legacy-chain compatibility

Older releases shortened some fields after computing their seal. The `ledger.sealed-since` marker distinguishes those historical records from records written by the corrected implementation. Before the marker, a mismatching record may be classified as `SHORTENED` when its link is intact and a field is at its historical limit. After the marker, a mismatch is `BROKEN`.

## Verification

Run `gradle :core:ledger:test`. The tests cover chain integrity, incremental verification, Android-compatible serialization and the pre/post-marker compatibility rule. The Android database adapter is exercised through the shared database test setup.
