// found: clean-meridian@26d29d4 apps/chat/web/soc-presets.js, whole file (lines 1-58)
/* Meridian Chat 3.0.00: per-SoC starting points for Tweaks › Build › Auto-tweak (autotune.js), from public llama.cpp
   results. Rule: no number is made up. A value is either taken from the linked source (its "src" says which), derived by a
   stated rule ("rule"), or left to the short on-phone sweep ("sweep" / absent = Chat's default). Every entry still gets a
   seconds-long confirm bench on the phone before anything is applied, and the owner can undo it.
   match: tested against "ro.soc.model ro.hardware ro.board.platform | GPU name" (lower case). ctx is never a fixed number:
   Chat picks the largest context that fits the phone's free RAM (as llama-server --fit does), so it is "fit" everywhere.
   Sources were read on 2026-11-24. */
(function () {
  var S = {
    alen_s26: "https://jonathansblog.co.uk/running-local-llms-on-android-with-llama-cpp-in-termux",
    xclipse_ub: "https://github.com/ggml-org/llama.cpp/pull/28531",
    xclipse_vk: "https://github.com/ggml-org/llama.cpp/issues/7351",
    elite_ocl: "https://github.com/ggml-org/llama.cpp/discussions/23736",
    ocl_doc: "https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/OPENCL.md",
    s24u: "https://github.com/Ishabdullah/OpenCL-S24-Ultra",
    sd778_8g2: "https://huggingface.co/datasets/vovaxa44/snapdragon778g-llama-cpp-opencl-bench",
    d9400_vk: "https://github.com/ggml-org/llama.cpp/discussions/10879",
    d9400_atlas: "https://tokatlas.github.io/hardware/dimensity-9400/",
    d9300_vk: "https://github.com/greyoak111/cccodroid-components/issues/47",
    ollama_pc: "https://github.com/ollama/ollama/pull/6264"
  };
  /* field: [value, how] with how = "src:<key>" | "rule:<why>" */
  var P = [
    { id: "exynos2600", name: "Exynos 2600 (Xclipse 960)", match: /xclipse 960|exynos ?2600/,
      backend: ["gpu", "rule:the source's -ngl 40 is every layer of the 16-layer LFM2.5 1.2B it measured, so all layers on the GPU (alen_s26)"], threads: ["3", "src:alen_s26"], cpumask: ["0x1C0", "src:alen_s26"],
      note: "Measured on LFM2.5 1.2B Q8_0 (not Qwen3.5): all layers on Vulkan with 3 threads on cores 6-8 (-C 0x1C0) ~932 t/s prompt, 47 t/s generation; -ngl 99 -t 2 45-48 t/s; all 10 cores on the CPU 21.9 t/s. A bigger model differs, so it is only one candidate in the test." },
    { id: "exynos2500", name: "Exynos 2500 (Xclipse 950)", match: /s5e9955|xclipse 950|exynos ?2500/,
      backend: ["gpu", "rule:same Xclipse family as the 2400 and 2600, where Vulkan beats the CPU (xclipse_vk, alen_s26)"], ngl: ["99", "rule:full offload, as measured on Xclipse 940 (xclipse_ub)"],
      note: "SoC id s5e9955 from a public Xclipse 950 driver probe; no public llama-bench thread sweep found, so threads, mask and ubatch come from the sweep." },
    { id: "exynos2400", name: "Exynos 2400 (Xclipse 940)", match: /s5e9945|xclipse 940|exynos ?2400/,
      backend: ["gpu", "src:xclipse_vk"], ngl: ["99", "src:xclipse_ub"], threads: ["4", "src:xclipse_ub"], ub: ["64", "src:xclipse_ub"], ubUntil: 10829,
      note: "Vulkan 17 t/s vs CPU 8 t/s (gemma 2B Q6_K). On builds before b10829 an ubatch of 128 or more drops prompt speed from ~436 to ~10 t/s on the 32 KiB shared-memory Xclipse 940: ubatch 64 there; newer builds keep the default." },
    { id: "sd8elite", name: "Snapdragon 8 Elite (Adreno 830)", match: /sm8750|adreno.{0,12}830/,
      backend: ["opencl", "src:elite_ocl"], ngl: ["99", "src:elite_ocl"], threads: ["4", "src:elite_ocl"], cpumask: ["0xf", "src:elite_ocl"], ctk: ["f16", "src:elite_ocl"], fa: ["off", "src:elite_ocl"],
      cpu: { threads: ["6", "src:elite_ocl"], cpumask: ["0x3f", "src:elite_ocl"] },
      note: "OpenCL (Adreno kernels): 4 threads on cores 0-3 (-C 0xf), f16 KV (q8_0 crashes OpenCL SET_ROWS), FA off with offload (the XMEM GEMM it measured at +5% is on by default on Adreno in current llama.cpp). CPU only: 6 threads -C 0x3f; 8 threads lost 55% generation. Needs a build with OpenCL (Tweaks › Build); without it the CPU values apply." },
    { id: "sd8gen3", name: "Snapdragon 8 Gen 3 (Adreno 750)", match: /sm8650|adreno.{0,12}750/,
      backend: ["cpu", "src:s24u"], threads: ["6", "rule:performance cores (1 Cortex-X4 + 5 Cortex-A720), Ollama's rule (ollama_pc); the S24 Ultra screen also ran 6 (s24u)"], ub: ["256", "src:s24u"], ctk: ["f16", "src:s24u"],
      note: "Generic OpenCL was slower than the CPU on an S24 Ultra (prompt -33%, generation -67%); its CPU screen used 6 threads, batch 512 / ubatch 256, f16 KV." },
    { id: "sd8gen2", name: "Snapdragon 8 Gen 2 (Adreno 740)", match: /sm8550|adreno.{0,12}740/,
      backend: ["cpu", "src:sd778_8g2"], threads: ["4", "src:sd778_8g2"], fa: ["off", "src:sd778_8g2"],
      note: "OnePlus 11: CPU -t 4 45 t/s prompt, 13.8 t/s generation (Qwen2.5-3B Q4_K_M); OpenCL slower at every -ngl; FA with offload was a loss." },
    { id: "sd778", name: "Snapdragon 778G / 778G+ (Adreno 642L)", match: /sm7325|adreno.{0,12}642/,
      backend: ["cpu", "src:sd778_8g2"], threads: ["4", "src:sd778_8g2"], fa: ["off", "src:sd778_8g2"],
      note: "Reno7 (778G): CPU -t 4 best (-t 6 and -t 8 slower); OpenCL slower at every -ngl. The 778G+ (Honor 70) is the same design at higher clocks, so the same start applies; the confirm bench checks it." },
    { id: "sd7s3", name: "Snapdragon 7s Gen 3 (Adreno 810)", match: /sm7635|adreno.{0,12}810/,
      backend: ["opencl", "src:ocl_doc"], ngl: ["99", "rule:full offload, as llama.cpp's OpenCL guide runs it"],
      note: "Adreno 810 is listed as supported by llama.cpp's OpenCL backend; no public thread sweep found." },
    { id: "d9400", name: "Dimensity 9400 (Immortalis-G925)", match: /mt6991|immortalis.{0,4}g925/,
      backend: ["gpu", "src:d9400_atlas"], ngl: ["99", "src:d9400_vk"], env: { GGML_VK_DISABLE_COOPMAT: ["1", "src:d9400_vk"] },
      note: "Vulkan 36 t/s vs CPU 2.95 t/s (Qwen3.5-0.8B Q4_K_M); the Vulkan scoreboard notes prompt is faster with cooperative matrix off." },
    { id: "d9300", name: "Dimensity 9300 (Immortalis-G720)", match: /mt6989|immortalis.{0,4}g720/,
      backend: ["gpu", "src:d9300_vk"], ngl: ["99", "src:d9300_vk"],
      note: "Vendor Vulkan in Termux without root: full offload 67.8 t/s generation vs CPU 3.1 t/s (Qwen2.5-0.5B Q4_K_M)." },
  ];
  window.SOC_PRESETS = { sources: S, list: P };
})();
