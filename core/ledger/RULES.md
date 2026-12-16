# Trust Ledger: rules

## Dependencies and ownership

1. Use only declared station dependencies; the Java dependency graph is checked by Gradle and the station graph by `python3 tools/check/check.py --check`.
2. The ledger owns creation, sealing and verification of trust records. Android persistence is behind the `Ledger.Rows` adapter; the ledger does not open database files directly.

## Ledger invariants

1. Records are append-only. A correction is another record, not an update or deletion.
   Checked by: `LedgerTest` chain and tamper tests.
2. All fields are shortened to their defined limits before the seal is computed.
   Checked by: `LedgerTest` field-limit and seal tests.
3. Canonical serialization matches Android `org.json` so records written by existing installations remain verifiable.
   Checked by: `LedgerTest.writtenAsAndroidWritesIt`.
4. The legacy `ledger.sealed-since` marker distinguishes records written before and after the shortening fix.
   Checked by: `LedgerTest.beforeTheMarkerTheOldShorteningIsKnownAfterItNot`.
5. Incremental verification remains failed after a broken chain until a full verification succeeds.
   Checked by: `LedgerTest` incremental verification tests.

## Commands

`gradle :core:ledger:test` runs the station's JVM tests. Android database persistence is provided by `DbRows` through the shared Mind database and should be covered by the Core Android test/build path.
