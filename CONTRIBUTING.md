# Contributing

Meridian is a set of stations. A station is one folder. It has `station.json` (id, name, kind, state, purpose, after), `CONTEXT.md`, `RULES.md`, and its own tests under `test/`.

## Layout

Areas are top-level folders: `kernel/`, `library/`, `fixer/`, `bus/`, `ports/`, `core/`, `engine/`, `phone/`, `hardware/`, `front/`, `fetch/`, `cloud/`, `peer/`, `care/`, `voice/`, `update/`, `lab/`, `lang/`, `agent/`, `media/`, `tools/`, `docs/`.

One station = one folder inside an area. Its `after` lists what it needs first. `tools/check/check.py` checks the order and fails if an ORDER file is stale.

## Checks

From the repository root:

```sh
python3 tools/check/check.py --check
node tools/check/test_stations.js
node tools/check/test_pages.js
```

One station's tests:

```sh
node tools/check/test_stations.js agent/coder
```

JVM tests (stations with `src/main/java`):

```sh
gradle test
```

Commands that run on the phone are in [COMMANDS.md](COMMANDS.md).

## Commit rules

One branch: `integration-audited`. Fetch and rebase before every push. Never force-push. Run the checks before you push. Do not build an APK unless the task asks for it.

## Adding a station

```sh
python3 tools/gen/scaffold.py <area> <name>
```

Then fill `station.json`, `CONTEXT.md`, `RULES.md`, and add tests.

Agents: read [AGENTS.md](AGENTS.md).
