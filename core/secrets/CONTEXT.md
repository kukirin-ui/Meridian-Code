# Secrets

Core's secret boundary: encrypted API/provider key storage, secret detection for text and structured values, and the shared backup allow-list.

- Kind: service · state: built · after: cloud/platforms · web after: kernel/page
- Dependencies: `cloud/platforms`; the page-side rules also depend on `kernel/page` (see `station.json`).

## Key storage

- `Secrets` owns provider slots, compatibility with the existing preference/blob format, and the save/clear result contract.
- `SecretStore` is the Android adapter for the Keystore key and encrypted preferences.
- Keys are encrypted with AES/GCM using the existing Android Keystore alias and preference names so upgrades can continue to read existing values. Empty values clear a slot.
- The page receives status and masked values only; it must not receive the plaintext key.

## Detection and generated rules

`conf/secret-rules.json` is the source of truth for secret patterns. `tools/gen/gensecrets.py` generates the Java rules and the page-side masking rules. `SecretScan` reports rule names and counts, never matched secret values. It scans string values in parsed JSON, not property names.

## Backup boundary

`conf/backup.json` is the allow-list for data Android may copy during backup or device transfer. The generator produces each app's backup XML and manifest attributes. Models, credentials, encrypted key blobs, pairing tokens, caches and conversations are excluded.

## Verification

Run `gradle :core:secrets:test` and `python3 tools/gen/gensecrets.py --check`; the repository-wide checker also validates generated backup rules. The station is built; the old `planned` label in earlier notes was stale.


SecretScan.scanValues is fail-closed: exceeding the nesting or character budget returns a non-empty `scan-incomplete` finding, so incomplete input cannot pass a write boundary as clean.
