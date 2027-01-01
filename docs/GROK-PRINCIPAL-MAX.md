# GROK Principal Max Plan — Making Meridian the Strongest Offline Android Workbench

**Branch:** `grok-principal-max` (from `integration-audited` @ c8c768c)
**Status:** Research + design collection + first station scaffold. No runtime changes yet. All proposals require owner review, station ownership checks, and device evidence before implementation.
**Author note:** Produced by Grok acting as Meridian Principal Engineer. Respects existing station boundaries, evidence-first rules, and AGENTS.md discipline.

## Progress on this branch
- [x] Research collected (Termux isolation limits, hybrid NPU/GPU/CPU patterns).
- [x] `hardware/capability-probe` station scaffolded (station.json, CONTEXT.md, RULES.md, TASK.md, run/check stubs). State: proposed.
- [x] Isolation + hybrid inference sketches added in `docs/GROK-ISOLATION-HYBRID.md`.
- [ ] Owner prioritisation and device evidence for any runtime change.
- [ ] Wire probe into engine/fit and engine/router.
- [ ] Optional proot-distro path in fixer/sandbox.

## Goal
Turn Meridian into the unambiguously strongest offline-first Android engineering + local multi-agent LLM system. Not by adding competing infrastructure, but by hardening, adapting, and accelerating what already exists (Core governor, elevation, Fixer sandbox, engine router, Mind, peer mesh, AVF Labs).

## Verified facts from research (2027-01-01)

### Termux isolation (no root)
- Termux executes natively; no default containerization. proot / proot-distro available (`pkg install proot-distro`).
- proot-distro provides a Linux userland (Ubuntu/Debian/Alpine) but is **not a security boundary** (user-space syscall interception, no real namespaces/cgroups/mount isolation). `--isolated` skips some host binds.
- Real namespaces, cgroups, seccomp-bpf full sandbox require root or kernel support that stock Android often withholds.
- Experimental user-space sandboxes exist (e.g. abwrap: seccomp + ptrace for RO binds, private tmp, limited /proc). Not production-grade isolation against a determined attacker.
- Conclusion for Meridian: Strengthen existing `fixer/sandbox` + `agent/coder` with proot-distro optional guest for untrusted model code, plus capability tokens from Core. Document limits clearly (as SECURITY.md already does for Media). Do not claim full sandbox without root.

### Inference performance (Snapdragon / Adreno / Hexagon focus)
- llama.cpp has CPU, OpenCL (Adreno), Vulkan, and experimental Hexagon NPU backends.
- On many Snapdragon phones OpenCL GPU is slower than well-tuned CPU for generation (documented on 778G, 8 Gen 2).
- NPU (Hexagon) shows strong prefill gains; hybrid NPU-prefill + CPU-decode is a recurring winning pattern (examples: 31 t/s small models on 8 Gen 1 NPU; hybrid beats pure CPU/GPU on several benches).
- Core affinity (pinning to performance cores) matters; over-subscription hurts on asymmetric cores (Oryon, etc.).
- Meridian already has expert cache, proven-settings, port router, Heat Guard, and S26-optimized measurements. Extension path: runtime backend probe + hybrid selector inside `engine/router` + `engine/fit`.

### Existing Meridian strengths to amplify (not replace)
- Evidence-first Fixer (sandbox verification before keep).
- Rootless elevation with SPAKE2, signature permission, UID uniqueness, CommandLog.
- Core as single arbitrator (memory, heat, jobs, knowledge ledger).
- 166 stations with check.py, layers, functions, probes.
- Deterministic Media, on-device AVF Labs, peer mesh, Mind with evidence tiers.

## Proposed high-impact work (ordered by leverage)

### 1. Device Capability Probe + Adaptive Execution (highest leverage) — SCAFFOLDED
**New station:** `hardware/capability-probe` (proposed, after `hardware/memory-guard`, `engine/fit`).
- On Core start / Self-Test: measure RAM free, AVF presence, Vulkan/NPU/OpenCL availability, thermal headroom, process limits, 16 KB page support, SoC family.
- Emit `OBSERVED` Mind cards + a device matrix fragment.
- `engine/fit` and `engine/router` consume the probe to select:
  - Model size / expert cache aggressiveness.
  - Backend (CPU / hybrid NPU-prefill / Vulkan / OpenCL only if measured faster).
  - Labs mode (full AVF vs Termux-only).
- Degraded paths already partially exist; make them first-class and automatic.

### 2. Stronger Untrusted Code Isolation (proot-distro + capability tokens)
**Extend** `fixer/sandbox` and `agent/coder` (do not create competing sandbox). See `docs/GROK-ISOLATION-HYBRID.md`.
- Optional proot-distro guest for model-generated or untrusted scripts.
- Core issues short-lived capability tokens; sandbox refuses work without valid token.
- Explicit resource limits via elevation where shell user allows.
- Update SECURITY.md and station RULES with precise limits (proot is not a VM).
- Keep Node permission model + network-off for Media as the fast path.

### 3. Hybrid Inference Orchestrator
**Extend** `engine/router`, `engine/fit`, `engine/start-port`, `engine/bench-runner`. See sketches document.
- Runtime probe for Hexagon NPU / Vulkan / OpenCL vs CPU (reuse proven-settings pattern).
- Prefer NPU or GPU for prefill when measured faster; fall back to CPU for decode.
- Expose "Find the fastest cores / backends" already partially present; make it multi-backend and persist results as VERIFIED cards.
- Thermal-aware: Heat Guard already exists; tie backend choice to current thermal headroom.

### 4. Self-Healing + Multi-Device Evidence Mesh
**Extend** `care/supervisor`, `care/survival`, `peer/mesh`, `core/work`.
- Strengthen the secondary process that already answers while Core restarts.
- Peer mesh: exchange signed evidence packs (sandbox pass/fail, bench results) so one device can validate a fix or setting on another.
- Automatic job migration / resume for long Labs / Fixer / Coder runs.

### 5. Unique Feature Hardening (differentiators)
- Fixer: parallel multi-hypothesis sandbox ranking (SBFL + MBD + real run) already has slots; make ranking stricter and export as shareable score cards.
- Media: generate interactive telemetry scenes from Gaming live data (deterministic).
- Labs: reproducible build attestation (hash of kit + source tree) written to ledger.
- Knowledge: automatic device-specific CAPABILITIES fragment generated from probe + Self-Test.

## Implementation discipline (must follow)
1. Every change is a station (or extension of an existing one). Update station.json, CONTEXT.md, RULES.md, tests, and capabilities.json in the same commit.
2. `python3 tools/check/check.py` must pass before any push.
3. Device evidence required for anything that touches elevation, AVF, thermal, or inference backends. JVM / Node tests are not sufficient.
4. No new competing services. Core remains the single arbitrator.
5. Preserve evidence tiers and audit trails.
6. Author commits as owner; Co-Authored-By for agent.

## Immediate next steps on this branch
1. Owner reviews this plan and prioritizes 1–2 items.
2. Implement the pure probe logic inside `hardware/capability-probe` (JVM-testable) and the Android bridge.
3. Add contract tests so `engine/fit` and `engine/router` accept the capability object.
4. Device run on at least S26 + one other SoC before claiming improvement.

## Open questions / assumptions
- Exact Hexagon NPU integration surface available to Termux on non-rooted Android (vendor libraries, permissions).
- Whether proot-distro `--isolated` + capability tokens is sufficient for Meridian’s threat model (model-generated code, not remote attacker with device access).
- Owner preference on branch policy (this branch exists at explicit request; normal work stays on `integration-audited`).

---

*This document is a collection of research-backed proposals. Nothing in it is implemented or claimed as working until verified on device and merged under normal Meridian process.*
