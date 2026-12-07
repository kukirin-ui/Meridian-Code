# What Core really is

Read by hand on 7 Dec from Clean-Meridian 499baaa, next to the generated table (atlas/anatomy/core.md, tools/anatomy.py).

171 code files, 27,707 lines. Not ours: the adb library (3,988 lines) and sherpa-onnx's Java API (1,682), both retired
as copies (they come back as dependencies). Ours: about 22,000 lines.

## What it does, by job

| Job | Where | Lines |
|---|---|---|
| Knowledge: cards, search, outcomes, episodes, Trust Ledger, mirror, proof, upkeep | mind/Mind (1,358) and mind/, data/ | 6,792 |
| Looking at itself: Health, Maintenance, Caretaker, pulse (Beat), the part list (Organism), Refresh, memory guard, roster | mind/, mem/ | about 2,200 |
| Work for the apps: Termux jobs, ModelGate, Residency, wake, the "Online off" VPN, game posture | work/ (WorkService 911) | 1,930 |
| Aurora's ears and voice: wake word, hearing, speech (sherpa-onnx) | auralis/ | 2,090 |
| System access through Wireless debugging (adb pairing, an elevated helper) | elevation/ | about 2,300 |
| Doors the apps use: 2 exported providers (FamilyData, FamilyPrefs), 3 exported services (WorkService, MindService, ElevationService) | data/, settings/, work/, mind/, elevation/ | (in the above) |
| Screens: the hub, Compose screens, Core's web page | hub/, ui/, web/ | about 4,900 |
| Other: language packs, phone to phone, first run, install and update | lang/, peer/, setup/, install/, update/ | about 1,500 |

## The pulse, as it really is

- Core keeps a list of 45 parts of the whole family (Organism.java, generated from docs/ports.json): the apps, the
  ports, the model servers, guards, stores and learners, each with how often it runs, its repair and one sentence for the
  owner.
- only 9 of the 45 ever write a beat: core.memgov, core.caretaker, core.deepcheck, core.search, core.refresh,
  core.modelgate, core.learndaily (in Core) and parallel.fixer, parallel.mining (Parallel's pages). The other 37 never do.
- A part that runs "on demand" is never late by design, so for most of the list Health cannot tell a dead part from an
  unused one.
- Three parts are dormant by the list's own words: rule mining, the change detector, and the ranker ("to be removed").
- shared/web/meridian-pulse.js is not health at all: a daily snapshot of the knowledge, the adapters and the Radar.

## The self-check, as it really is

- Health (Survival Mode): free storage, the mirror's last write and the ledger's new records on every publish; the
  database's integrity and the whole ledger chain weekly or while the phone rests. Core only.
- Maintenance gathers everything into 8 kinds of problems: storage, recovery, degraded, deepcheck, care, crash, search,
  termuxperm. By default it only shows them; in read-write it repairs the safe ones itself, at most 3 times a day each.
- The Caretaker runs 7 kinds of upkeep (rollup, merge, retire, vacuum, immune, purge, Termux sessions) and learns at which
  moments upkeep goes well.
- Nothing checks: the model servers 8080 to 8083 (only the search pair is checked), the Termux bridge itself (only its
  permission), whether the apps are alive (only their crash records), or the phone's ~/.meridian folder.

## Aurora, as she really is

Three pieces in three places:

- shared/web/meridian-aurora.js (829 lines), loaded by every app's Deck: the assistant. She answers from the manual,
  Health, the cards and what is on the screen; anything else goes to Chat's model when one runs. Her memory is Core data
  aurora/state.
- auralis/ in Core (2,090 lines): her ears, voice and wake word, on the phone, off unless turned on.
- mind/Refresh: puts the release notes and the manual into the Mind as cards, so she knows what is new.

## What this changes in the new system

1. The 45-part list is the old system's own station list. Its fields go into station.json: how often it runs, its repair,
   its one sentence for the owner, what it depends on (after).
2. Every station beats, not 9 of 45: the supervisor writes a beat whenever it starts a station or sees it end, so no
   station can be silent, and "never" and "late" mean something again.
3. The self-check covers what nothing checks today: each model port answers its health request, a round trip through
   the Termux bridge, each app checks in, and the folder guard.
4. Aurora splits cleanly: what she says and from which source (core/aurora, no screen in it), her ears and voice
   (core/voice), her card and orb (front).
