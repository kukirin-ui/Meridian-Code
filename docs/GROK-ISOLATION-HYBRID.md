# Isolation & Hybrid Inference Sketches

Companion to `docs/GROK-PRINCIPAL-MAX.md`. These are design notes only. Implementation must go through existing stations (`fixer/sandbox`, `agent/coder`, `engine/router`, `engine/fit`, `engine/bench-runner`).

## Isolation (untrusted model-generated code)

### Current state (verified)
- SECURITY.md already states that Media model code is a guard rail, not a sandbox: Termux has no process isolation without root.
- `fixer/sandbox` and `agent/coder` already require confirmation or scoped windows and roll back unproven changes.

### Proposed extension (no new station)
1. Optional **proot-distro guest** for high-risk jobs (model-written scripts, unknown language toolchains).
   - Install once (Alpine preferred for size).
   - Launch with `--isolated` when available.
   - Bind only the specific workspace path.
2. **Capability tokens** issued by Core (`core/work` or `core/secrets` pattern).
   - Short-lived, scoped to one job ID + path + allowed syscalls class.
   - Sandbox entry point refuses to start without a valid token.
3. Explicit documentation update in SECURITY.md and the affected stations' RULES.md stating the residual risk (proot is user-space path rewriting, not a kernel boundary).

### Why this is the strongest practical option without root
- proot-distro is already in Termux repositories and used by the community for Linux userlands.
- Full namespaces/cgroups/seccomp-bpf require root or kernel features stock Android withholds.
- Combining it with Core-issued tokens and the existing evidence/rollback path raises the bar without pretending to be a VM.

## Hybrid Inference Orchestrator

### Current state
- `engine/router` + `engine/fit` + `engine/bench-runner` + proven-settings already exist.
- S26-specific measurements and expert cache are in place.
- llama.cpp supports CPU, OpenCL (Adreno), Vulkan, and experimental Hexagon NPU backends.

### Proposed extension
1. Capability probe (new station) supplies available backends and thermal headroom.
2. `engine/bench-runner` gains a multi-backend mode: measure prefill and decode separately for CPU, NPU (if present), Vulkan, OpenCL.
3. `engine/router` prefers:
   - NPU or GPU for prefill when the measured prefill rate is higher and thermal headroom allows.
   - CPU (or hybrid hand-off) for decode.
4. Persist the winning configuration as a VERIFIED card tied to the device fingerprint from the probe.
5. Heat Guard already pauses heavy work; the router consults the same thermal state before choosing a high-power backend.

### Evidence requirement
Any claim of "faster" must come from a device run recorded by `engine/bench-runner` and stored with the evidence tier. No hard-coded assumptions beyond the existing S26 baseline.

## Next concrete files to touch (when owner prioritises)
- `hardware/capability-probe` (scaffold already on this branch).
- `engine/fit` and `engine/router` contract tests that accept a capability object.
- `fixer/sandbox` RULES.md + optional proot wrapper script.
- SECURITY.md clarification paragraph.
