> **Historical baseline (2026-12-11).** The branch names, commit IDs, station counts and CI run IDs below describe the baseline at that date, not the current repository head. Current repository orientation: `docs/REPOSITORY_STATUS.md`.

# Baseline — the state this work starts from (MASTER.md, workstream A)

Recorded on 2026-12-11. Every later report names its own base and new commit, measured against this one.

## Branches

| branch | head | what it is |
|---|---|---|
| `main` | `c356e78` | the old base: kernel, fixer, engine, library only. No app is built from it. |
| `work` | `55aafdf` | the rewrite as it was handed over on 2026-12-10: five apps, all CI green. |
| `integration-audited` | `30631f7` → this work | `work` plus 26 later commits (Core bootstrap and diagnostics, per-port setup, adapters, Parallel Labs, the Core registry). |

`work`'s nine commits after their common base (`c9d3308`) were already contained in `integration-audited`: `git diff origin/integration-audited origin/work` showed only `integration-audited`'s own additions, plus one hand-off note. `d1a2121` merges `work` in, so `work` is now an ancestor and nothing on it can be lost. Findings below are from `integration-audited` only.

## Checks at the base (`30631f7`)

| check | result |
|---|---|
| `python3 tools/check/check.py --check` | `stations ok` |
| CI on `30631f7` | check 48767429872, chat 48767429965, core 48767430033, gaming 48767429908, parallel 48767429948, nullcloud 48767429984: all success |
| `gradle test` (JDK 21, here) | 96 test tasks, 131 test classes, 513 tests: 0 failed, 0 skipped, after the two local-environment fixes below |

**Two failures found locally that CI does not show**, both real:

- `update/setup` `InventoryTest.corePageRendersEverySectionInTheScheme` passed a script containing `°` to `node -e`. A command line is encoded in the platform charset, so on a machine with a C locale the test failed. Fixed: the script uses the `°` escape, so the test means the same on every machine.
- `third/qrcodegen` (Nayuki's upstream code) does not compile with `-Werror` on JDK 20+: the `lossy-conversions` lint flags an `int`-to-`byte` compound assignment. CI uses JDK 17, which has no such lint. **Not changed:** it is vendored upstream code. It must be handled before CI moves past JDK 17.

## Inventory at the base

Generated from the stations, not typed: `docs/INVENTORY.md` (written by `tools/gen/genstations.py`, checked by `tools/check/check.py --check`).

- **151 stations in 20 areas:** 100 built, 44 planned, 5 found, 2 proposed, 0 merged.
- **At the base, 23 built stations had no tests of their own.** Here is how each now stands:
  - **15 are covered by other stations' tests** that use their classes, e.g. `fixer/hitting-sets` by `fixer/mbd`.
  - **Two had no test anywhere:** `library/query` and `library/words`. Both now have their own tests (`QueryTest`, `WordsTest`).
    - The words test showed that a code comment claimed `e-mail` becomes `email`. It does not: only halves of at most 3 letters are joined, exactly as in the old engine.
    - The comment is corrected; the rule is unchanged, because the parity test pins it.
  - **`kernel/db` is an interface.** Its implementations are tested: `PyDb`, `AndroidDb`, `FrameworkDb`.
  - **`ports/8080` … `ports/8085` are configuration.** `genports --check` validates them against the topology.
    - **Open:** their `check` scripts still print `NOTBUILT`. What a phone would ask "is this port ready" is not written yet.
  - **`front/core` is Android-only.** CI compiles it into Core's APK; its page is tested by `update/setup` with the mock.
  - **`engine/stop-port`** is a script station with its own `check`.
  - **After this:** every `built` station has a stated piece of evidence. `docs/INVENTORY.md` shows which.
- **The typed counts in two area notes were stale.**
  - `fixer/CONTEXT.md` said "12 stations: 8 built, 4 proposed"; there are 28 (21 built, 6 planned, 1 proposed).
  - `engine/CONTEXT.md` said "31 stations … not connected"; there are 17 (12 built, 4 found, 1 proposed), and `engine.*` is connected through Core.
  - Both now carry a generated block, so the counts cannot drift again.
- **`found/` copies:** 262 files in 74 stations. They are references only.
  - The app builds take only `src/main/java`, `src/android/java` and the files `web/assets.json` names (`tools/build/chat_sources.py`).
  - `tools/check/check.py` now refuses an `assets.json` entry that points into a `found/` folder.

## What the checker proves now, and what it does not

`tools/check/check.py --check` now also fails on:
- a field `station.json` does not know (a typo like `aftre` used to be ignored);
- an `after` that is not a list;
- `merged` without `into` naming a real station;
- a loop in `after` across areas (before, only loops inside one area were found);
- a page shipping a `found/` copy;
- a stale `docs/INVENTORY.md`.

`tools/check/test_check.py` breaks each rule in a throwaway worktree and expects the checker to fail with that rule's message: 15 cases, all caught. CI runs it after the check.

The checker does **not** prove:
- that stations work together at run time;
- that two pieces of code with different names do not do the same thing;
- anything about a phone.

Those need integration tests and the phone; `docs/OWNERSHIP.md` and `docs/DUPLICATES.md` record what is known.
