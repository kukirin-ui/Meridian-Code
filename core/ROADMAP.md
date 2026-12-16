# Core domain roadmap

This area has seven station records. The current dependency order and lifecycle state are maintained in the generated `ORDER` file; the full inventory and evidence are in `docs/INVENTORY.md`.

- Six stations are marked `built`.
- `hub` is marked `merged` into `front/core`; it is historical migration evidence, not a pending implementation.
- Work that remains for a built station belongs in a tracked issue or a clearly scoped follow-up; do not silently relabel a built station as unfinished.

Regenerate/check the station inventory and order with:

```sh
python3 tools/check/check.py
python3 tools/check/check.py --check
```
