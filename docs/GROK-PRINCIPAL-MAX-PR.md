# PR Summary — grok-principal-max capability work

**Branch:** `grok-principal-max`
**Base:** `integration-audited`
**Status:** Pure logic + sketches + tests. No live Core wiring. No device evidence claims.

## What landed

### hardware/capability-probe (proposed station)
- `station.json`, `CONTEXT.md`, `RULES.md`, `TASK.md`
- Pure probe: `web/capability-probe.js` + JVM `CapabilityProbe.java`
- Never invents values; unknown stays unknown
- Node + JUnit tests
- Android bridge skeleton (`CapabilityBridge.java`) — RAM + AVF only
- Mind card sketch (`web/mind-card.js`) → OBSERVED payload
- Self-Test entry sketch (`web/selftest-entry.js`) — drift detection

### Consumers (sketches only)
- `engine/fit/web/capability-contract.js` + test
- `engine/router/web/hybrid-selector-sketch.js`
- `fixer/sandbox/web/isolation-note.md`

## What is intentionally not done
- Live wiring into Core start / Self-Test
- Real `mind.put`
- Thermal / NPU / 16 KB / SoC detection (needs device)
- Any claim that a backend is faster

## How to verify (Termux)
```sh
cd ~/Meridian-Code-grok
git checkout grok-principal-max
node hardware/capability-probe/test/capabilityprobetest.js
node hardware/capability-probe/test/mindcardtest.js
node hardware/capability-probe/test/selftestentrytest.js
node engine/fit/test/capabilitycontracttest.js
```

## Next (owner + device)
1. Call `CapabilityBridge.collect` from Core start and Self-Test.
2. Persist via Mind.
3. Let `engine/fit` and `engine/router` read the card.
4. Collect evidence on ≥2 SoCs before marking the station built.
