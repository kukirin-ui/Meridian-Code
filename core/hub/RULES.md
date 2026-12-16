# Hub: migration record

This station is merged into `front/core` and is not part of the runtime dependency closure.

1. Keep the migration target explicit in `station.json` (`state: merged`, `into: front/core`).
   Checked by: `python3 tools/check/check.py --check`.
2. Do not reintroduce a second Core composition root. Runtime assembly belongs to `CoreApp`.
   Checked by: review of `front/core/CoreApp.java` and `front/core/station.json`.

No runtime tests belong to this merged station. Its task file is historical migration evidence.
