// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 241-252 (BUILTIN)
  var BUILTIN = [
    /* 3.0.32 the owner's own set, measured on his Galaxy S26 (github.com/kukirin-ui/s26-llamacpp-tuning, RESULTS.md and
       scripts/llama-max.sh). GPU layers, threads and cores are not in it: those stay his. */
    { name: "Alen S26 (measured)", line: "Measured on this S26: flash attention off and f16 chat memory read long prompts 10× faster on the Xclipse.", builtin: true, run: { fa: "off", ctk: "f16" }, build: { arch: "armv8.6-a+fp16", native: false, kleidi: false, vulkan: true, btype: "Release", shared: false },
      note: "Flash attention off and KV f16: at 4K of chat the Xclipse GPU reads the prompt about 10× faster that way. The build is armv8.6-a+fp16 with Vulkan, no SVE2 (−31…41 % prompt on the CPU), no KleidiAI (no gain on Q8_0): on the CPU it read the prompt 2.9× faster than Termux's package; on the GPU Termux's package was faster, so keep the build for CPU chats. GPU layers, threads and cores stay yours." },
    { name: "GPU, all in (Vulkan)", line: "Every layer on the GPU through Vulkan, with half-size chat memory and high priority.", builtin: true, run: { backend: "gpu", ngl: 99, fa: "on", ctk: "q8_0", ub: "512", prio: "2", poll: "50", mlock: "on" }, build: { vulkan: true, opencl: false } },
    { name: "CPU, KleidiAI + SME2", line: "CPU only, with Arm's KleidiAI kernels; they use SME2 by themselves where the CPU has it.", builtin: true, run: { backend: "cpu", sme: "", fa: "on", ctk: "q8_0", prio: "2" }, build: { kleidi: true, native: false, arch: "armv8.6-a+fp16", vulkan: false } },
    { name: "Adreno OpenCL", line: "Qualcomm's OpenCL backend instead of Vulkan, for Adreno GPUs.", builtin: true, run: { backend: "gpu", ngl: 99 }, build: { opencl: true, adreno: true, vulkan: false }, env: { OCL_VENDOR: "1" } },
    { name: "MoE: experts on the CPU", line: "Attention on the GPU; the experts stay on the CPU and are read from the file.", builtin: true, run: { backend: "gpu", ngl: 99, moe: "", ncmoe: "", fa: "on", ctk: "q8_0" } },
    { name: "Long context", line: "32K of chat, kept in a quarter-size chat memory.", builtin: true, run: { ctx: 32768, fa: "on", ctk: "q4_0" } },
    { name: "Cool and quiet", line: "Four threads, 4K of chat and an earlier heat pause.", builtin: true, run: { threads: 4, prio: "0", poll: "0", ctx: 4096 }, guard: { heat: { on: true, batt: 40, cpu: 75, gpu: 70, ap: 65 }, safe: { on: true, batt: 35, cpu: 62, gpu: 58, ap: 55 } } }
  ];
