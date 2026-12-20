# Constitution

The Meridian Constitution is shipped read-only inside Core. It defines the rules used by the action gate and the proof record store.

- Kind: rule · state: built · after: kernel/json, kernel/proof, library/mind, kernel/db
- Dependencies: `kernel/json`, `kernel/proof`, `library/mind`, `kernel/db` (see `station.json`).

## Implementation

- `conf/constitution.json` is the shipped rules document. A rules change is delivered with a new Core version; runtime code does not edit the file.
- `Constitution` reads the document, exposes its version/hash/rules, identifies consequential actions and applies the C4/C5 gate.
- `ProofStore` stores proposals and verification results in the Mind database's `proof` table.
- `ConstitutionApi` exposes the switch, proof proposal and verification operations to Core's Android runtime. The Trust Ledger records the corresponding decisions through the installed recorder.

If the document is missing or invalid, the built-in consequential-action defaults remain in force; the runtime does not silently permit a consequential action because configuration could not be read.

## Rules and tests

- C5 suspension refuses autonomous actions.
- C4 consequential actions require all proof fields.
- Only the proposer or Core may verify a permitted proof.

Run `gradle :core:constitution:test`. The shipped JSON is included by the Core APK assembly; the page/API wiring is owned by `front/core`.
