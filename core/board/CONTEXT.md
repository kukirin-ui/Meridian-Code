# Board

The one truth about what is on the phone and whether it works: every part's facts, each from a probe that looks at reality (files, apps, permissions, versions), never at a remembered flag. Health, Setup, Pulse, the Deck, the Voice page and Aurora read it; none keeps its own copy.

- Kind: store · state: built · after: kernel/json, bus/organism, bus/ports

## Why it exists

Before the Board, about ten parts each looked at the system on their own and kept their own copy of the truth. They
disagreed: Health said Aurora was not set up while the Voice page showed her files installed, because Setup kept its
steps in memory and the Voice page looked at the disk. The Board is where every part's state is seen once.

## How it works

- **Fact** (`meridian.core.board.Fact`): `owner:part` id, a state (`ok · working · missing · old · degraded · failed ·
  off · unknown`), one sentence for the owner, what is there (`have`) and what is wanted (`want`), what was looked at
  (`evidence`), the repair action if one exists, `needsYou` when only the owner can act, when it was checked and since
  when the state holds. `missing, old, degraded, failed` are problems; `off` (switched off by the owner), `working` and
  `unknown` are not.
- **Probe** (`meridian.core.board.Probe`): a station's look at itself. It reports all its facts every time; a fact it
  stops reporting is gone. It must be cheap: no download, install or start; a look that needs Termux uses the newest
  inventory and says its age.
- **Board** (`Board`): holds the facts, keeps `since` while a state holds, returns each change (for the Journal) and
  keeps the last 200. A probe that throws becomes `owner:check` failed and its other facts turn unknown.
- **Looks** (`Looks`): makes the probes look, each only when its last look is older than its `maxAgeMs` or when asked.
  No loop of its own.
- **CoreBoard** (Android): makes the probes named in each station's `station.json` (`"probe"`, carried by the registry
  in `bus/organism`) with Core's Context; a class that cannot be made is a probe that always fails, so it shows. A
  station that changed something calls `CoreBoard.poke(c, owner)`. The Board is published to the other apps through
  `FamilyDataProvider` (namespace `board`, key `state`).

## Writing a probe for a station

1. A pure class in the station's `src/main/java` that turns what was seen into `Fact.Draft`s (tested on the JVM), e.g.
   `voice/aurora` `AuroraLook`, `update/setup` `SetupLook`, `library/refresh` `RefreshLook`.
2. A thin Android class in `src/android/java` that reads the phone and calls it, implementing `Probe`, with a
   constructor taking `Context` and `owner()` returning the station id: `AuroraProbe`, `SetupProbe`, `RefreshProbe`.
3. In `station.json`: `"probe": "<the Android class>"` and `core/board` in `after`.
4. `python3 tools/gen/registry.py` and `python3 tools/check/probes.py --list` (the station leaves the waiting list).

## Who reads it now

- `update/setup` `MeridianSetup.stateJson`: Setup's steps (Aurora, Termux, Termux's part) are done when the Board's facts
  are ok, whatever an earlier run remembered. Health's "Setup is not finished" reads these steps.

Next: Health, Setup's page, Pulse and the Voice page read the Board directly; the Journal writes down its changes.
