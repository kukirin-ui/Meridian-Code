# Core domain

The `core/` area contains the shared services owned by Meridian Core. It is one part of the Core Android app, not the complete app: the application entry point and screen live in `front/core/`, while the app manifest composes this area with the stations listed in `front/core/station.json`.

<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->
10 stations: 9 built, 1 merged. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

## Current composition

- `constitution`: ships the read-only ruleset and records proof proposals and verification.
- `ledger`: appends trust decisions to the shared Mind database and verifies the hash chain.
- `reasoner`: model-free diagnosis and next-check selection; it uses the shared hitting-set and bandit implementations.
- `secrets`: owns secret storage/scanning rules and the shared backup allow-list.
- `settings`: validates and publishes the family's shared helper, thermal and network settings.
- `work`: owns long-running jobs, Termux execution, model routing/wake requests, phone readings and task leases.
- `hub`: merged into `front/core`; it is retained as migration evidence, not a separately built runtime station.

The stations are connected through their declared `after` dependencies and the app composition root. `front/core/CoreApp.java` installs the runtime APIs; `front/core/CoreActivity.java` exposes the page bridge. The app's full dependency closure is defined by `front/core/station.json`, not by the list of folders under this area.

## Build and checks

- Test one station: `gradle :core:<id>:test`.
- Test the Core app's Java dependency closure: `gradle :front:core:test` where that project is present in the Gradle settings.
- Check station metadata, generated registries, page dependencies and duplicate function bodies: `python3 tools/check/check.py --check`.
- Check the Core page in the stand-in browser: `node tools/check/pageload.js core --check`.
- Build the unsigned Core APK with the configured Android SDK/NDK: `sh tools/build/build-core.sh <out-dir>`.

A passing source or metadata check is not a substitute for an Android build or a device test. Record those separately; do not describe them as passed unless they were run.
