# Platform

Core's Hardware Capability Profile: what the phone is and can do (identity, firmware, SoC, CPU, GPU, drivers, NPU, memory, storage, display, APIs), built once from Android's own answers and, with wireless debugging, the shell's; rebuilt only when the firmware, the patch or the read level changes. Published on prm.platform; Core's PLATFORM screen and every app read it and never probe the hardware again. Live readings stay on tlm.phone (hardware/system).

- Kind: store · state: built · after: kernel/json · web after: bus/ports
- `Platform` (plain Java): the shell's read (`cmd()`), the parser and the profile (`build`), the key (`key`).
- `PlatformApp` (Android): the app-level read, in the same tagged sections.
- Core builds and publishes it: core/work `PlatformKeeper` (at Core's start; again when the key changes or on Build again). Core's page shows it (front/core, Platform tab).
- `web/meridian-platform.js`: how a page reads it (`MeridianPlatform`).

## Two reads, one parser

The app read covers what any app may read (Build, PackageManager features, ActivityManager, displays, codecs, /proc/cpuinfo,
cpufreq, /proc/meminfo, /proc/version). The shell read (through Core's helper, once wireless debugging is paired) adds all
system properties, SurfaceFlinger's GLES line, `cmd gpu vkjson`, the NPU's libraries and NNAPI services, storage and
SELinux. A shell section replaces the app's. Every row carries where its value came from; a row the app level cannot read
says `need: "shell"`. Identifiers of this one phone (serial numbers, IMEI, MAC addresses) are never kept.

## Each row: value, source, time, verification, capability, limitation

`verified` only from Meridian's own measurements: the Mind's build cards whose run worked (Core hands them in as
`==MEASURED`; section "Measured by Meridian", `caps.measured`). `observed` is what Android, the kernel or the driver said;
`inferred` is worked out from other rows. There is no confidence number: the verification level is the confidence, as
everywhere in Meridian. When the measurements change, Core makes the profile again from the kept read (`platform.raw`)
without reading the phone again.

## What can stop a job, and what an update changed

Section `limits`: virtual machines (the feature `android.software.virtualization_framework`), the memory page (4 or 16 KB), Android's limit
for background programs, and whether the kernel's memory pressure can be read. Section `changed` is there only after a new firmware or
security patch: `PlatformKeeper` compares the profile before with the one after (`changedLines`, only rows both reads could answer) and keeps
the list until the next update.

## What the AI engine reads from it

`caps.vk` (fp16, int8, integer dot, cooperative matrix, bf16, subgroup, shared memory: the features ggml-vulkan uses),
`caps.cpuFlags` (dotprod, i8mm, bf16, SVE2, SME2: llama.cpp's CPU kernels) and `caps.npu` (present, vendor, and why
Meridian does not use it). These are the driver's answers to Android; the engine's own Vulkan in Termux can load another
driver (vk_icd) and reports its devices when a port starts.

## Sources

- Vulkan versions and the PackageManager features: https://source.android.com/docs/core/graphics/implement-vulkan
- ggml-vulkan's device features: https://github.com/ggml-org/llama.cpp/pull/10597 (cooperative matrix), integer dot product (VK_KHR_shader_integer_dot_product)
- llama.cpp's Hexagon backend (experimental): https://github.com/ggml-org/llama.cpp/pull/16547
- Exynos 2600 NPU through LiteRT (Exynos AI LiteCore): https://developers.google.com/edge/litert/next/samsung
