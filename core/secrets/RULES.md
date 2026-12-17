# Secrets: rules

## Dependencies and ownership

1. Use the dependencies declared in `station.json`; Gradle and the repository station checker validate the dependency graph.
2. Secret patterns are defined in `conf/secret-rules.json`. Generated Java and page-side copies must be refreshed and checked with `tools/gen/gensecrets.py`.
3. Android Keystore and encrypted preference access stay behind `SecretStore`; callers and the page never receive plaintext keys.

## Its own

1. Preserve the existing key alias, preference names, slot mapping and AES/GCM blob format so an upgrade can read keys already stored on a phone.
   Checked by: `SecretsTest` compatibility tests.
2. Empty key values clear the corresponding slot; invalid providers are refused.
   Checked by: `SecretsTest`.
3. Secret scans return rule identifiers and counts, never matched secret values.
   Checked by: `SecretScanTest`.
4. The shared backup allow-list excludes credentials, encrypted key blobs, models, pairing tokens, caches and conversations.
   Checked by: `python3 tools/gen/genbackup.py --check` and the repository checker.

## Commands

Run `gradle :core:secrets:test`, `python3 tools/gen/gensecrets.py --check` and `python3 tools/gen/genbackup.py --check`.


4. Secret scanning must fail closed when any configured depth/size bound is exceeded; skipped JSON values must never be treated as clean.
   Checked by: SecretScanTest.depthAndSizeLimitsFailClosed.
