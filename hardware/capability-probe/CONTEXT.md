# Device capability probe

- Kind: service · state: proposed · after: kernel/json, hardware/memory-guard, engine/fit, care/pulse

## Purpose

Meridian is currently measured and optimised primarily on a Galaxy S26. This station removes that assumption.

On Core start and during Self-Test it measures:

- Free and total RAM (physical + any valid swap, reusing memory-guard rules).
- AVF / VirtualMachineManager support (`android.software.virtualization_framework`).
- Available inference backends (CPU always; Vulkan, OpenCL/Adreno, Hexagon NPU if detectable without root).
- Current thermal headroom and the device's observed throttling behaviour.
- Process limits and 16 KB page alignment status.
- SoC family (via existing gensoc / cpu-clusters data where possible).

Results are written as Mind cards with evidence tier `OBSERVED` (or `VERIFIED` after a successful Self-Test cross-check). `engine/fit` and `engine/router` read these cards to choose model size, expert-cache aggressiveness, backend (prefer measured hybrid NPU-prefill + CPU-decode when faster), and whether Labs runs full AVF or Termux-only mode.

## Inputs / Outputs

- Inputs: readings from memory-guard, elevation (for privileged probes), existing SoC presets.
- Outputs: structured capability object + Mind cards. Never invents numbers; unreadable values stay unreadable.

## Open questions

- Exact non-root detection surface for Hexagon NPU and Vulkan device enumeration on stock Android.
- How often to re-probe (start + thermal events vs periodic).
- Persistence format so a cold start still has the last known capabilities.
