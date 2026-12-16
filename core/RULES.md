# Core domain rules

1. Every runtime station in this area has a matching `station.json`, `CONTEXT.md` and `RULES.md`; dependencies are declared in `after`. The repository checker validates metadata, dependency names, cycles, layer boundaries and generated ORDER files.
   Checked by: `python3 tools/check/check.py --check`.
2. A station marked `built` must not retain an open-work `TASK.md` or a `run`/`check` script that reports `NOTBUILT`.
   Checked by: `python3 tools/check/check.py --check`.
3. Java station dependencies are derived from `station.json`; do not add an undeclared cross-station dependency.
   Checked by: Gradle project dependencies and `python3 tools/check/check.py --check`.
4. A station's documentation describes its current implementation and names the test or check that supports each important invariant. Historical migration details are labelled historical, not presented as current runtime behavior.
   Checked by: review alongside source changes; generated inventory is checked by `tools/gen/genstations.py --check`.
5. The Core app composition is owned by `front/core`. This area documents only the `core/*` domain stations; the full app is described by `front/core/CONTEXT.md` and `docs/manual/core.md`.

## Documentation maintenance

Update the relevant station context, rules and user/developer manual in the same change as behavior. Prefer one current description over duplicated stale explanations. Keep generated files generated from their source of truth.
