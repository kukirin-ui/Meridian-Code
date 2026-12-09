# Engine

Everything around running models: the worlds (one llama-server per port), how each starts, its build, its settings, which
job goes where, when a world is kept, started or put to sleep, and the measurements. llama.cpp itself is not here; it
stays upstream's.

31 stations: 24 found in the old code, 3 planned, 3 proposed (recognized in the old code but missing from the map) and
1 merged. By kind: 9 endpoints (worlds), 6 services, 6 converters, 4 scripts, 4 stores, 1 rule, 1 UI choice. The order
they come in is ORDER (generated: each station needs only the ones above it).

## A station

Every station has its own place and its own program, nothing shared with another station. The layout follows the
service directory of the process supervisors Termux already ships (runit, the `termux-services` package) and s6:
`run` is the program, a supervisor restarts it when it dies, `log/` is its own log, `conf/` its own settings, and what it
needs first is written down, never implied by where it happens to sit.

    station.json   id, name, kind, state, purpose, after (what it needs first), found (what it took from the old code)
    CONTEXT.md     the same in plain words: what the old code really does, inputs, outputs, open questions
    run            its program; exits 3 (NOTBUILT) until it is written
    check          0 = ready, anything else = not
    conf/ data/ log/
    found/         the old code it recognized, copied untouched with where it came from (tools/harvest.py)

Nothing in a station is connected yet. The stations get their contracts (what goes in, what comes out) next; after that
each one is written anew against its contract, with found/ as the reference, and the old code it replaces is deleted
from Clean-Meridian in the same step.

## Recognized in the engine code but owned by other areas

These were read while going through the engine code and are left for their own areas, not harvested here:

- the Termux job runner (chat.js termuxRun, jobReading, termuxFree; port-windows.js shellScript, pollScript, take): phone/command-runner
- freeing RAM before a load (chat.js meshFreeRam, releaseRam; Guard's quiet phone, PhoneFocus): phone (or os/memory)
- the backend environment and GPU driver (tweaks-pro.js envScript, the Drivers page; ports-page.js useDriver): phone/driver-manager
- adapter training outcomes (chat.js trainAll, trainLog, trainOutcome, trainReward, trainSync, trainExport): core (learning)
- every Tweaks page itself (tweaks-llama.js, tweaks-pro.js drawers, port-windows.js windows, phone-page.js): ui

## Corrections to the map (system/ in Clean-Meridian, filled by keyword search)

- shared/web/port.js is the one-time export/import from the merged app, not the 8081/8082 worlds.
- shared/java/port/Port.java is the apps' bridge to the family (MeridianData, MeridianWork, import), not the build manager.
- shared/web/meridian-router.js routes knowledge cards (ICM policy and skills), not model requests: core/knowledge.
- embedding-service-8090 was merged into the embedding port's folder in Chat 3.0.37.

## Doubles found

The same job is done in two places today; each station's CONTEXT.md says which:

- fallback: Core's chains (ModelGate) and Chat's own 8080 to 8081 retry (coreAnswerNow)
- routing: Core by job (ModelGate) and Chat by difficulty (meshRoute)
- memory estimate: the Fit check (fitEstimate) and the MoE fit (moe.js fit)
- configuration base: soc-presets.js and tweaks-pro.js BUILTIN
- benches: Chat's speed test, Auto-tweak's grid and the port window's quick ask
- starting a world: meshLoadNow (8080), roleStart (8081, 8082) and extraStart (added ports)

## Tools

    python3 tools/harvest.py --old ../clean-meridian      refresh every found/ from the old code (fails on a piece it cannot find)
    python3 tools/check.py                                 check every station and rewrite ORDER
