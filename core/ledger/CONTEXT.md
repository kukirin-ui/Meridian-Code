# Trust Ledger

Every trust decision is appended as a sealed record chained to the previous record. Records are not edited or deleted; a correction is a new record. The whole chain can be checked, or only records added since the previous successful full check.

- Kind: store · state: built · after: library/mind, kernel/db, kernel/json, core/secrets, bus/ports, care/pulse, fixer/fingerprint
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

## The Journal (everything that happened)

Merged here on 19 Dec 2026 (it was briefly core/journal): the Ledger is Meridian's history, sealed trust records and,
beside them, the Journal.

- `Journal` over kernel/db's `Db`, table `journal`: first and last time, count, kind (`change`, `job`, `failure`,
  `note`), subject, from and to, one sentence, a detail, the build. Like Kubernetes' events, the same thing within 10
  minutes in the same build (numbers aside) adds to one line's count. Text that looks like a secret is never written.
  The newest 20 000 lines and 30 days are kept. `find(kind, thisBuild, text, limit)`, `counts()`.
- `CoreJournal` (Android): its own `meridian-journal.db` (bus/ports FrameworkDb), written on one thread; the page asks
  `journal.find`. `JournalProbe` puts its state on the Board. Every Board change is a line (wired in CoreApp).
- The Flight recorder reads it and shows it on the phone only; it never exports how the system is built.
