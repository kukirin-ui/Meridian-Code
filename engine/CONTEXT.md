# Engine

<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->
17 stations: 16 built, 1 merged. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

Everything around running models: the worlds (one llama-server per port), how each starts, its build, its settings, which
job goes where, when a world is kept, started or put to sleep, and the measurements. llama.cpp itself is not here; it
stays upstream's.

The counts above are generated from the stations (tools/gen/genstations.py) and checked on every push; they replace the
hand-typed "31 stations: 24 found, 3 planned, 3 proposed, 1 merged", written when the model worlds were still engine
stations (they are now ports/8080…8086). The order they come in is ORDER (generated: each station needs only the ones
above it).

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

What is connected, as of this note (docs/INVENTORY.md has every station's evidence; docs/OWNERSHIP.md who owns what):
engine/router's `Ask` answers the pages' `engine.*` questions on Core's provider (`EngineApi`, installed by CoreApp):
engine.speed (engine/speed-predictor), engine.fit and engine.memory (engine/fit, engine/gguf-reader), engine.tokens,
engine.pulse, engine.learn and engine.pack (the last three are library and care rules that Ask only forwards). The
other engine stations are called by their own pages or by other stations through "after", or not yet at all; a station
counts as connected only when another station's code calls it and a test shows the call, never because it is listed.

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
- configuration base: hardware/cpu-clusters soc-presets.js (device facts) and tweaks-pro.js BUILTIN
- benches: Chat's speed test, Auto-tweak's grid and the port window's quick ask
- starting a world: meshLoadNow (8080), roleStart (8081, 8082) and extraStart (added ports)

## Tools

    python3 tools/harvest.py --old ../clean-meridian      refresh every found/ from the old code (fails on a piece it cannot find)
    python3 tools/check/check.py                                 check every station and rewrite ORDER
