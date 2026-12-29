/* Meridian Chat 3.0.00: Tweaks › Build, Drivers and Presets (phone-page.js shows them as sections of Tweaks).
   Build   llama.cpp from source in Termux with every switch upstream has that matters on a phone, in categories: source,
           toolchain (CMake, Ninja or Make, clang, ccache, LTO), CPU (native, ARM architecture, KleidiAI and SME2, repack,
           OpenMP, all variants), Vulkan and SPIR-V (glslc from shaderc, validation, debug), OpenCL for Adreno, server and
           HTTPS, the programs to build, sanitizers. The exact commands are shown before they run. The build runs detached in
           Termux (it takes many minutes), its log and state are read while the page is open; "Run my build" puts the result
           in front of the package for every model start and speed test (chat.js llamaEnv).
   Drivers the Vulkan driver (Android's own, Mesa Turnip for Adreno, Mesa's wrapper) and llama.cpp's runtime switches,
           written to ~/.meridian/env and ~/.meridian/vk_icd, read by every start.
   Presets every setting of the model in focus, the build, the drivers, Heat Guard and Focus, saved under a name and loaded
           in one tap; built-in starting points; export and import as text.
   Upstream names checked against llama.cpp's build docs and ggml/CMakeLists.txt (2026-11). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("build.tweakspro", function () { return window.TweaksPro; });
(function () {
  "use strict";
  var W = window;
  var BLD = "$HOME/.meridian/build";

  /* ---------------------------------------------------------------- the build, in categories
     k: key, t: label, d: help, f: CMake variable (bool -> ON/OFF, sel/text -> value), p: Termux packages it needs,
     def: default, o: options for a choice */
  var CATS = [
    { id: "src", t: "Source", items: [
      { k: "repo", type: "text", t: "Repository", def: "https://github.com/ggml-org/llama.cpp", d: "Any git address of llama.cpp or a fork." },
      { k: "ref", type: "text", t: "Branch, tag or commit", def: "master", d: "A release tag (b1234) pins an exact version." },
      { k: "dir", type: "text", t: "Folder", def: "~/llama.cpp", d: "Kept between builds; only the changes are fetched." },
      { k: "fresh", type: "bool", t: "Clean build folder first", def: false, d: "Slower; use it when a switch does not seem to take." },
      { k: "keep", type: "bool", t: "Keep it only where it is faster", def: true, d: "3.0.32, as the owner\'s llama-max.sh: after the build a short llama-bench of the build against Termux\'s package, on the CPU and on the GPU, with an empty chat and with 2K tokens in it, on your model with its own threads and cores. Run my build is then on only where it was faster (on the S26: the CPU yes, the GPU no)." }
    ] },
    { id: "tool", t: "Toolchain", items: [
      { k: "gen", type: "sel", t: "Generator", def: "Ninja", o: [["Ninja", "Ninja (fastest)"], ["Unix Makefiles", "Make"]], p: { Ninja: ["ninja"], "Unix Makefiles": ["make"] } },
      { k: "btype", type: "sel", t: "Build type", f: "CMAKE_BUILD_TYPE", def: "Release", o: [["Release", "Release"], ["RelWithDebInfo", "Release with debug info"], ["MinSizeRel", "Smallest"], ["Debug", "Debug"]] },
      { k: "jobs", type: "text", t: "Parallel jobs (-j)", def: "", d: "Empty: every core. Fewer jobs keep the phone cooler." },
      { k: "ccache", type: "bool", t: "ccache", f: "GGML_CCACHE", def: true, p: ["ccache"], d: "Rebuilds take seconds instead of minutes." },
      { k: "lto", type: "bool", t: "Link-time optimisation", f: "GGML_LTO", def: false, d: "A little faster, much slower to build." },
      { k: "shared", type: "bool", t: "Shared libraries", f: "BUILD_SHARED_LIBS", def: false, d: "Off: one static program that never picks up another build's or Termux's libraries (3.0.33). On only for backends loaded at run time." },
      { k: "static", type: "bool", t: "Static binaries", f: "GGML_STATIC", def: false },
      { k: "cflags", type: "text", t: "Extra C/C++ flags", def: "", d: "e.g. -O3 -fno-plt. Letters, digits and = + - . , / only." }
    ] },
    { id: "cpu", t: "CPU", items: [
      { k: "native", type: "bool", t: "Native (this phone's CPU)", f: "GGML_NATIVE", def: false, d: "Uses every instruction this CPU has, SME too: Termux's clang 21 crashes compiling that on the S26 (exit 139), so it is off and the ARM architecture below is used." },
      { k: "arch", type: "sel", t: "ARM architecture", f: "GGML_CPU_ARM_ARCH", def: "armv8.6-a+fp16", o: [["", "Automatic"], ["armv8.6-a+fp16", "v8.6 + fp16 (best CPU build measured on the S26)"], ["armv8.2-a+dotprod+fp16", "v8.2 + dotprod + fp16"], ["armv8.6-a+dotprod+i8mm", "v8.6 + dotprod + i8mm"], ["armv9-a+sve2+i8mm", "v9 + SVE2 + i8mm"], ["armv9.2-a+sve2+i8mm+sme2", "v9.2 + SVE2 + i8mm + SME2"]], d: "Set it to build for a CPU without Native; not with All variants." },
      { k: "kleidi", type: "bool", t: "KleidiAI kernels", f: "GGML_CPU_KLEIDIAI", def: false, d: "Arm's matrix kernels (dotprod, i8mm, SME2) for Q4_0 and Q8_0 models." },
      { k: "repack", type: "bool", t: "Repack weights at load", f: "GGML_CPU_REPACK", def: true, d: "Q4_0 rearranged for the CPU's best kernel." },
      { k: "openmp", type: "bool", t: "OpenMP threads", f: "GGML_OPENMP", def: true, d: "Without it ggml uses its own thread pool." },
      { k: "dl", type: "bool", t: "Backends as loadable modules", f: "GGML_BACKEND_DL", def: false, d: "Needs shared libraries." },
      { k: "allvar", type: "bool", t: "All CPU variants", f: "GGML_CPU_ALL_VARIANTS", def: false, d: "One build for every ARM level, picked at run time. Needs modules; not with an architecture." }
    ] },
    { id: "vk", t: "Vulkan and SPIR-V", items: [
      { k: "vulkan", type: "bool", t: "Vulkan (GPU)", f: "GGML_VULKAN", def: true, p: ["vulkan-headers", "vulkan-loader-android", "shaderc", "vulkan-tools"], d: "Shaders are compiled to SPIR-V with glslc (shaderc) during the build." },
      { k: "glslc", type: "bool", t: "Point CMake at glslc", f: "Vulkan_GLSLC_EXECUTABLE", def: true, val: "$PREFIX/bin/glslc", d: "Helps when CMake cannot find the shader compiler." },
      { k: "spirvt", type: "bool", t: "SPIR-V tools", def: false, p: ["spirv-tools"], d: "spirv-val and spirv-dis, to inspect the compiled shaders." },
      { k: "vkval", type: "bool", t: "Validation layers", f: "GGML_VULKAN_VALIDATE", def: false, p: ["vulkan-validation-layers"] },
      { k: "vkchk", type: "bool", t: "Check every result against the CPU", f: "GGML_VULKAN_CHECK_RESULTS", def: false, d: "Very slow; finds a driver that computes wrong." },
      { k: "vkdbg", type: "bool", t: "Debug output", f: "GGML_VULKAN_DEBUG", def: false },
      { k: "vkmem", type: "bool", t: "Memory debug output", f: "GGML_VULKAN_MEMORY_DEBUG", def: false }
    ] },
    { id: "cl", t: "OpenCL (Adreno)", items: [
      { k: "opencl", type: "bool", t: "OpenCL", f: "GGML_OPENCL", def: false, p: ["opencl-headers", "ocl-icd", "clinfo"], d: "Qualcomm's backend for Adreno; uses the phone's own OpenCL driver (/vendor/lib64)." },
      { k: "adreno", type: "bool", t: "Adreno-tuned kernels", f: "GGML_OPENCL_USE_ADRENO_KERNELS", def: true },
      { k: "clembed", type: "bool", t: "Kernels inside the binary", f: "GGML_OPENCL_EMBED_KERNELS", def: true },
      { k: "clprof", type: "bool", t: "Profiling", f: "GGML_OPENCL_PROFILING", def: false }
    ] },
    { id: "out", t: "Programs and server", items: [
      { k: "server", type: "bool", t: "HTTP server", f: "LLAMA_BUILD_SERVER", def: true },
      { k: "ssl", type: "bool", t: "HTTPS (OpenSSL)", f: "LLAMA_OPENSSL", def: true, p: ["openssl"], d: "Lets llama.cpp download models over https." },
      { k: "targets", type: "multi", t: "Programs", def: ["llama-server", "llama-cli", "llama-bench"], o: ["llama-server", "llama-cli", "llama-bench", "llama-quantize", "llama-perplexity", "llama-gguf-split", "llama-embedding", "test-backend-ops"] }
    ] },
    { id: "dbg", t: "Diagnostics", items: [
      { k: "asan", type: "bool", t: "Address sanitizer", f: "LLAMA_SANITIZE_ADDRESS", def: false },
      { k: "ubsan", type: "bool", t: "Undefined-behaviour sanitizer", f: "LLAMA_SANITIZE_UNDEFINED", def: false },
      { k: "tsan", type: "bool", t: "Thread sanitizer", f: "LLAMA_SANITIZE_THREAD", def: false },
      { k: "werror", type: "bool", t: "Warnings are errors", f: "LLAMA_FATAL_WARNINGS", def: false }
    ] }
  ];
  /* ---------------------------------------------------------------- drivers and runtime switches */
  var DRIVERS = [["system", "Android's own driver", "vulkan-loader-android: the phone's Vulkan driver (Adreno, Mali, Xclipse, PowerVR)."],
    ["turnip", "Mesa Turnip (Adreno)", "Open-source Vulkan for Adreno 6xx to 8xx (mesa-vulkan-icd-freedreno, x11-repo). Often faster and more complete than the stock driver."],
    ["wrapper", "Mesa wrapper", "Mesa's layer over the phone's own driver (mesa-vulkan-icd-wrapper, x11-repo): newer Vulkan features on the same driver."],
    /* 3.0.32 Mesa RADV ported to Xclipse (github.com/rCiDK/radv-xclipse, MIT). 3.0.33 measured on the owner's S26 (Xclipse 960,
       2026-12-05): it runs llama.cpp from Termux with no root; it offers integer dot product and fp16 but NOT
       VK_KHR_cooperative_matrix (llama.cpp: matrix cores none, as with Android's driver); Qwen3.5-4B Q8_0 pp128 253 / tg32 13.0
       against 245 / 12.4 with Android's driver, the same within the phone's spread. Per port: Tweaks › Ports. */
["radv", "RADV for Xclipse (experimental)", "Mesa's open AMD driver ported to Samsung Xclipse. On the S26 it runs llama.cpp about as fast as Android's driver and offers no matrix cores. Put radv-xclipse*.zip in Download, then Apply. Uses Termux's generic Vulkan loader; Android's own driver comes back with System."]];
  var RUNENV = [
    { k: "GGML_VK_VISIBLE_DEVICES", t: "Vulkan devices", d: "Which GPUs llama.cpp sees, e.g. 0.", rx: /^\d(,\d){0,3}$/ },
    { k: "GGML_VK_PREFER_HOST_MEMORY", t: "Prefer shared memory", d: "1: buffers in memory the CPU and GPU share; can help phones.", rx: /^[01]$/ },
    { k: "GGML_VK_DISABLE_F16", t: "No f16 shaders", d: "1: for drivers with broken half-precision.", rx: /^[01]$/ },
    { k: "GGML_VK_DISABLE_COOPMAT", t: "No cooperative matrix", d: "1: for drivers whose matrix extension is slow or wrong.", rx: /^[01]$/ },
    { k: "GGML_VK_DISABLE_INTEGER_DOT_PRODUCT", t: "No integer dot product", d: "1: for drivers that mis-handle it.", rx: /^[01]$/ },
    { k: "GGML_KLEIDIAI_SME", t: "SME2 thread cap (KleidiAI)", d: "Empty: auto-detect (best). 0: off. N: SME2 on at most N threads (also per model).", rx: /^\d$/ },
    { k: "GGML_VK_DISABLE_GDN_CHUNKED", t: "No chunked GDN (Qwen3.5 on Vulkan)", d: "1: the older path for Qwen3.5's linear-attention layers; the new one needs GPU matrix cores. Test both on your GPU.", rx: /^[01]$/ },
    { k: "GGML_MOE_PREFETCH", t: "Reading experts from the file", d: "For a mixture of experts larger than the memory on llama.cpp. 0: left to Android. 1: exactly the chosen experts. 2: those in memory are worked out meanwhile. Empty: 2.", rx: /^[0-2]$/ },
    { k: "OCL_VENDOR", t: "OpenCL from the phone's driver", d: "1: llama.cpp's OpenCL uses /vendor/lib64 (Adreno).", rx: /^[01]$/ }
  ];

  /* ---------------------------------------------------------------- state */
  function all() { var o = []; CATS.forEach(function (c) { c.items.forEach(function (it) { o.push(it); }); }); return o; }
  function cfg() {
    if (!X.build || typeof X.build !== "object") X.build = {};
    var b = X.build; all().forEach(function (it) { if (b[it.k] === undefined) b[it.k] = Array.isArray(it.def) ? it.def.slice() : it.def; });
    if (!b.driver) b.driver = "system"; if (!b.env || typeof b.env !== "object") b.env = {};
    return b;
  }
  var SAFE = /^[\w@:\/.~+=,-]*$/;
  function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function home(p) { return String(p).replace(/^~(?=\/|$)/, "$HOME"); }

  /* what is wrong with a configuration, before anything runs */
  function problems(b) {
    var p = [];
    if (!/^https:\/\/[\w.-]+\/[\w.\/-]+$/.test(b.repo)) p.push("The repository must be an https git address.");
    if (!/^[\w.\/-]{1,80}$/.test(b.ref)) p.push("The branch, tag or commit has characters git does not use.");
    if (!/^~?[\w.\/-]{1,120}$/.test(b.dir)) p.push("The folder has characters that are not allowed.");
    if (b.jobs && !/^\d{1,2}$/.test(b.jobs)) p.push("Jobs must be a number.");
    if (b.cflags && !SAFE.test(b.cflags.replace(/ /g, ""))) p.push("Extra flags may use letters, digits and = + - . , / only.");
    if (b.allvar && !b.dl) p.push("All CPU variants needs Backends as loadable modules.");
    if (b.dl && !b.shared) p.push("Loadable backends need shared libraries.");
    if (b.allvar && b.arch) p.push("All CPU variants and an ARM architecture cannot be used together.");
    if (b.tsan && b.asan) p.push("The thread and address sanitizers cannot be used together.");
    if (!b.targets.length) p.push("Choose at least one program.");
    return p;
  }
  function packages(b) {
    var ps = ["git", "cmake", "clang"];
    all().forEach(function (it) {
      if (!it.p) return;
      if (Array.isArray(it.p)) { if (b[it.k]) ps = ps.concat(it.p); }
      else if (it.p[b[it.k]]) ps = ps.concat(it.p[b[it.k]]);
    });
    if (b.driver === "turnip") ps.push("mesa-vulkan-icd-freedreno");
    if (b.driver === "wrapper") ps.push("mesa-vulkan-icd-wrapper");
    if (b.driver === "radv") ps.push("vulkan-loader-generic", "unzip");
    return ps.filter(function (x, i) { return ps.indexOf(x) === i; });
  }
  function cmakeArgs(b) {
    var a = ["-G " + q(b.gen)];
    all().forEach(function (it) {
      if (!it.f) return;
      if (it.k === "glslc") { if (b.vulkan && b.glslc) a.push("-D" + it.f + "=" + it.val); return; }
      if (["adreno", "clembed", "clprof"].indexOf(it.k) >= 0 && !b.opencl) return;
      if (["vkval", "vkchk", "vkdbg", "vkmem"].indexOf(it.k) >= 0 && !b.vulkan) return;
      if (it.type === "bool") a.push("-D" + it.f + "=" + (b[it.k] ? "ON" : "OFF"));
      else if (b[it.k] !== "" && b[it.k] != null) a.push("-D" + it.f + "=" + q(b[it.k]));
    });
    if (b.cflags) { a.push("-DCMAKE_C_FLAGS=" + q(b.cflags), "-DCMAKE_CXX_FLAGS=" + q(b.cflags)); }
    a.push("-DLLAMA_BUILD_TESTS=" + (b.targets.indexOf("test-backend-ops") >= 0 ? "ON" : "OFF"), "-DLLAMA_BUILD_EXAMPLES=OFF");
    return a;
  }
  /* the build script itself: every step echoes STEP, the result lands in ~/.meridian/bin */
  /* 3.0.32 the comparison after the build (b.keep): the model to measure on, with its own threads, cores and GPU layers */
  function cmpModel() {
    try {
      var ms = meshModels(), id = (X.autotune && X.autotune.pick) || X.mesh.loaded, m = ms.find(function (x) { return x.id === id; });
      if (!m) m = ms.slice().sort(function (a, b) { return (Number(a.bytes) || 9e12) - (Number(b.bytes) || 9e12); })[0];
      if (!m || !m.file) return null;
      var tu = meshTuneFor(m), gl = meshNgl(m, Object.assign({}, tu, { backend: tu.backend === "cpu" ? "gpu" : tu.backend }));
      return { file: meshPath(m.file), name: m.name, threads: tu.threads, cores: tu.cores || "", ngl: gl };
    } catch (e) { return null; }
  }
  function compare(b, c) {
    var ts = c.cores && SAFE.test(c.cores) ? 'command -v taskset >/dev/null 2>&1 && TS="taskset -c ' + c.cores + '"' : 'taskset -cp 0-$(($(ls -d /sys/devices/system/cpu/cpu[0-9]* | wc -l)-1)) $$ >/dev/null 2>&1 || true';   /* no cores chosen: every core, not the saving ones Core's commands run on */
    var bench = function (side) { return 'sc() { timeout 300 $TS "$1" -m "$M" -t ' + c.threads + ' -ngl ' + (side === "gpu" ? c.ngl : 0) + ' -p 256 -n 64 -d 0,2048 -r 2 -o jsonl 2>/dev/null | grep "^{" | sed -n \'s/.*"avg_ts": *\\([0-9.]*\\).*/\\1/p\' | tr "\\n" " "; }'; };
    var L = ["set +e", "echo STEP compare", "M=" + q(c.file) + '; OLD="$PREFIX/bin/llama-bench"; NEW="$HOME/.meridian/bin/llama-bench"; TS=""; ' + ts,
      'if [ -f "$M" ] && [ -x "$OLD" ] && [ -x "$NEW" ]; then',
      '  ratio() { awk -v o="$1" -v n="$2" \'BEGIN{k=split(o,a," ");split(n,b," ");s=0;m=0;for(i=1;i<=k;i++) if(a[i]>0&&b[i]>0){s+=log(b[i]/a[i]);m++} if(m) printf "%.2f", exp(s/m); else printf "0"}\'; }',
      '  C=0; G=0'];
    ["cpu"].concat(b.vulkan && c.ngl > 0 ? ["gpu"] : []).forEach(function (side) {
      L.push("  " + bench(side), '  sleep 30; o=$(sc "$OLD"); sleep 30; n=$(LD_LIBRARY_PATH="$HOME/.meridian/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" sc "$NEW")',
        '  ' + (side === "cpu" ? "C" : "G") + '=$(ratio "$o" "$n"); echo "CMP ' + side + ' $' + (side === "cpu" ? "C" : "G") + '"');
    });
    L.push('  W=""; awk "BEGIN{exit !($C >= 1.0)}" && W=cpu; awk "BEGIN{exit !($G >= 1.0)}" && W=${W:+all}; [ "$W" = "" ] && awk "BEGIN{exit !($G >= 1.0)}" && W=gpu',
      '  if [ -n "$W" ]; then echo "$W" > $HOME/.meridian/use_build; echo "NOTE measured on ' + String(c.name).replace(/[^A-Za-z0-9 .+_-]/g, "") + ': your build against Termux\'s package, CPU x$C, GPU x$G. Run my build is on for: $W"',
      '  else rm -f $HOME/.meridian/use_build; echo "NOTE measured on ' + String(c.name).replace(/[^A-Za-z0-9 .+_-]/g, "") + ': your build was not faster (CPU x$C, GPU x$G); Termux\'s package keeps running the models"; fi',
      'else echo "NOTE no comparison: it needs a model file and llama-bench in both the build and Termux\'s package"; fi', "echo STEP done");
    return L;
  }
  /* o (3.0.33, a port's own build, ports-page.js): o.out where the programs go (default ~/.meridian/bin), o.bdir the
     CMake folder inside the source (default build-meridian), so two presets never share one */
  function script(b, cmp, o) {
    o = o || {};
    var d = home(b.dir), jobs = b.jobs || "$(nproc)", L = [], OUT = o.out || "$HOME/.meridian/bin";
    /* a build is demanding work: the four fastest cores (tools/build/cores.sh is the same rule); jobs = $(nproc) follows it */
    L.push("F=$(for c in /sys/devices/system/cpu/cpu[0-9]*; do echo \"$(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null) ${c##*cpu}\"; done | awk 'NF==2' | sort -k1,1rn -k2,2rn | awk '{ if (NR<=4) l=l (l?\",\":\"\") $2 } END { if (NR>=6) print l }'); [ -z \"$F\" ] || taskset -cp \"$F\" $$ >/dev/null 2>&1 || true");
    L.push("set -e", 'D="' + d + '"; O="$D/' + (o.bdir || "build-meridian") + '"', "echo STEP tools");
    L.push("for p in " + packages(b).join(" ") + '; do dpkg -s "$p" >/dev/null 2>&1 || NEED="$NEED $p"; done');
    L.push('case "$NEED" in *mesa-*) dpkg -s x11-repo >/dev/null 2>&1 || pkg install -y x11-repo;; esac');
    L.push('[ -z "$NEED" ] || echo "Installing:$NEED"', 'for p in $NEED; do pkg install -y "$p" || echo "NOTE $p is not in your repositories"; done');
    L.push("echo STEP source");
    L.push('if [ -d "$D/.git" ]; then cd "$D"; git remote set-url origin ' + q(b.repo) + '; else git clone --depth 1 ' + q(b.repo) + ' "$D"; cd "$D"; fi');
    L.push("git fetch --depth 1 origin " + q(b.ref) + " && git checkout -q FETCH_HEAD", 'echo "COMMIT $(git rev-parse --short HEAD)"');
    if (b.fresh) L.push('rm -rf "$O"');
    L.push("echo STEP configure", 'cmake -S . -B "$O" ' + cmakeArgs(b).join(" "));
    L.push("echo STEP build", 'cmake --build "$O" -j ' + jobs + " --target " + b.targets.join(" "));
    L.push("echo STEP install", "mkdir -p " + OUT,
      'for f in "$O"/bin/*; do case "$(basename "$f")" in llama-*|test-*|*.so) cp -f "$f" ' + OUT + '/;; esac; done',
      'find "$O" -name "*.so" -exec cp -f {} ' + OUT + '/ \\; 2>/dev/null || true',
      OUT + '/llama-server --version 2>&1 | head -n 3 || true');
    if (b.keep && cmp && b.targets.indexOf("llama-bench") >= 0) L = L.concat(compare(b, cmp)); else L.push("echo STEP done");
    return L.join("\n");
  }
  /* run detached: the script and its wrapper are written as base64 (no quoting at all), Termux keeps it after the job ends */
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function launch(body) {
    var wrap = 'cd ' + BLD + '\necho $$ > pid\ntermux-wake-lock 2>/dev/null\necho "RUNNING $(date +%s)" > state\nsh run.sh > log 2>&1; c=$?\necho "EXIT $c $(date +%s)" > state\nrm -f pid\ntermux-wake-unlock 2>/dev/null\n';
    return "mkdir -p " + BLD + " && cd " + BLD + "\n"
      + 'if [ -s pid ] && kill -0 "$(cat pid)" 2>/dev/null; then echo BUSY; exit 0; fi\n'
      + "echo " + b64(body) + " | base64 -d > run.sh\necho " + b64(wrap) + " | base64 -d > go.sh\n"
      + "setsid nohup sh go.sh > /dev/null 2>&1 < /dev/null &\necho STARTED";
  }
  var STATUS = "cat " + BLD + "/state 2>/dev/null || echo NONE\necho ---\ngrep -E '^(STEP|COMMIT|NOTE|Installing)' " + BLD + "/log 2>/dev/null | tail -n 12\necho ---\ntail -n 18 " + BLD + "/log 2>/dev/null\necho ---\n[ -f $HOME/.meridian/use_build ] && echo USE yes; ls $HOME/.meridian/bin 2>/dev/null | tr '\\n' ' '";
  function parse(out) {
    var p = String(out || "").split("---\n"), st = (p[0] || "").trim(), m = st.match(/^(RUNNING|EXIT) (\d+)(?: (\d+))?/);
    var steps = (p[1] || "").split("\n").filter(Boolean);
    return { state: m ? (m[1] === "RUNNING" ? "running" : m[2] === "0" ? "done" : "failed") : "none", code: m && m[1] === "EXIT" ? Number(m[2]) : null,
      at: m ? Number(m[1] === "RUNNING" ? m[2] : m[3]) * 1000 : 0, steps: steps, tail: (p[2] || "").trim(), use: /USE yes/.test(p[3] || ""), bins: (p[3] || "").replace(/USE yes\s*/, "").trim().split(/\s+/).filter(Boolean) };
  }

  /* ---------------------------------------------------------------- the drivers file */
  function envScript(b) {
    var L = ["set -e", "mkdir -p $HOME/.meridian", ": > $HOME/.meridian/env.new"];
    RUNENV.forEach(function (e) {
      var v = b.env[e.k]; if (v == null || v === "" || !e.rx.test(String(v))) return;
      if (e.k === "OCL_VENDOR") { if (v === "1") L.push('echo \'export LD_LIBRARY_PATH="/vendor/lib64${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\' >> $HOME/.meridian/env.new'); return; }
      L.push("echo 'export " + e.k + "=" + v + "' >> $HOME/.meridian/env.new");
    });
    L.push("mv -f $HOME/.meridian/env.new $HOME/.meridian/env");
    var pick = { turnip: "freedreno", wrapper: "wrapper" }[b.driver];
    if (b.driver === "radv") L.push(
      'R=$HOME/.meridian/drivers/radv-xclipse; mkdir -p $R',
      /* the newest zip in Download (the workflow's artifact, or one from its releases), unpacked once */
      'Z=$(ls -t /sdcard/Download/radv-xclipse*.zip /sdcard/Download/*/radv-xclipse*.zip 2>/dev/null | head -n 1)',
      'if [ -n "$Z" ] && { [ ! -s $R/vulkan.radeon.so ] || [ "$Z" -nt $R/vulkan.radeon.so ]; }; then rm -rf $R/x; mkdir -p $R/x; unzip -o -q "$Z" -d $R/x; S=$(find $R/x -name vulkan.radeon.so | head -n 1); [ -z "$S" ] && { IZ=$(find $R/x -name "radv-xclipse*.zip" | head -n 1); [ -n "$IZ" ] && unzip -o -q "$IZ" -d $R/x && S=$(find $R/x -name vulkan.radeon.so | head -n 1); }; [ -n "$S" ] && cp -f "$S" $R/vulkan.radeon.so && echo "UNPACKED $Z"; rm -rf $R/x; fi',
      'if [ -s $R/vulkan.radeon.so ]; then printf \'{"file_format_version":"1.0.0","ICD":{"library_path":"%s","api_version":"1.4.0"}}\' "$R/vulkan.radeon.so" > $R/radv_icd.json; echo "$R/radv_icd.json" > $HOME/.meridian/vk_icd; echo "DRIVER $R/vulkan.radeon.so";',
      'else rm -f $HOME/.meridian/vk_icd; echo "NODRIVER radv-xclipse: no radv-xclipse*.zip in Download"; fi');
    else if (pick) L.push('J=$(ls $PREFIX/share/vulkan/icd.d/*' + pick + '*.json 2>/dev/null | head -n 1)',
      '[ -n "$J" ] && { echo "$J" > $HOME/.meridian/vk_icd; echo "DRIVER $J"; } || { rm -f $HOME/.meridian/vk_icd; echo "NODRIVER ' + pick + '"; }');
    else L.push("rm -f $HOME/.meridian/vk_icd", "echo DRIVER system");
    L.push('command -v vulkaninfo >/dev/null 2>&1 && { [ -s $HOME/.meridian/vk_icd ] && export VK_ICD_FILENAMES="$(cat $HOME/.meridian/vk_icd)"; vulkaninfo --summary 2>/dev/null | grep -E "deviceName|driverName|driverInfo|apiVersion" | head -n 6; vulkaninfo 2>/dev/null | grep -q VK_KHR_cooperative_matrix && echo "MATRIX cores: VK_KHR_cooperative_matrix is there" || echo "MATRIX no VK_KHR_cooperative_matrix in this driver"; } || true');
    return L.join("\n");
  }

  /* ok means the job ended, not that its shell exit code was zero. Its output ends with "exit N". */
  function envApplied(r) {
    var out = String(r && r.out || ""), m = out.match(/(?:^|\n)exit\s+(-?\d+)\s*$/);
    return !!(r && r.ok && m && Number(m[1]) === 0 && !/^(?:NODRIVER|NOLOADER)\b/m.test(out));
  }

  /* ---------------------------------------------------------------- presets */
  var RUN_KEYS = ["backend", "threads", "ngl", "ctx", "b", "ub", "fa", "ctk", "n", "think", "extra", "cores", "sme"].concat(typeof ADV_KEYS !== "undefined" ? ADV_KEYS : []);
  var BUILTIN = [
    /* a preset measured on one SoC lives with that SoC's facts (engine/proven-settings/conf/soc-presets.json, DUPLICATES.md
       C4): here only its id; its name, run, build and note are filled in below. 3.0.32: the owner's own set, measured on his
       Galaxy S26 (github.com/kukirin-ui/s26-llamacpp-tuning). GPU layers, threads and cores are not in it: those stay his. */
    { soc: "exynos2600", builtin: true },
    { name: "GPU, all in (Vulkan)", line: "Every layer on the GPU through Vulkan, with half-size chat memory and high priority.", builtin: true, run: { backend: "gpu", ngl: 99, fa: "on", ctk: "q8_0", ub: "512", prio: "2", poll: "50", mlock: "on" }, build: { vulkan: true, opencl: false } },
    { name: "CPU, KleidiAI + SME2", line: "CPU only, with Arm's KleidiAI kernels; they use SME2 by themselves where the CPU has it.", builtin: true, run: { backend: "cpu", sme: "", fa: "on", ctk: "q8_0", prio: "2" }, build: { kleidi: true, native: false, arch: "armv8.6-a+fp16", vulkan: false } },
    { name: "Adreno OpenCL", line: "Qualcomm's OpenCL backend instead of Vulkan, for Adreno GPUs.", builtin: true, run: { backend: "gpu", ngl: 99 }, build: { opencl: true, adreno: true, vulkan: false }, env: { OCL_VENDOR: "1" } },
    { name: "MoE: experts on the CPU", line: "Attention on the GPU; the experts stay on the CPU and are read from the file.", builtin: true, run: { backend: "gpu", ngl: 99, moe: "", ncmoe: "", fa: "on", ctk: "q8_0" } },
    { name: "Long context", line: "32K of chat, kept in a quarter-size chat memory.", builtin: true, run: { ctx: 32768, fa: "on", ctk: "q4_0" } },
    { name: "Cool and quiet", line: "Four threads, 4K of chat and an earlier heat pause.", builtin: true, run: { threads: 4, prio: "0", poll: "0", ctx: 4096 }, guard: { heat: { on: true, batt: 40, cpu: 75, gpu: 70, ap: 65 }, safe: { on: true, batt: 35, cpu: 62, gpu: 58, ap: 55 } } }
  ];
  /* the SoC-measured sets, from the SoC's entry: [value, how] pairs give their value; one whose SoC is not in the list is dropped */
  (function () {
    var L = (W.SOC_PRESETS && W.SOC_PRESETS.list) || [], v = function (p) { return Array.isArray(p) ? p[0] : p; };
    for (var i = BUILTIN.length - 1; i >= 0; i--) {
      var b = BUILTIN[i]; if (!b.soc) continue;
      var e = L.filter(function (x) { return x.id === b.soc; })[0];
      if (!e || !e.preset) { BUILTIN.splice(i, 1); continue; }
      var run = {}; ["fa", "ctk"].forEach(function (k) { if (e[k]) run[k] = v(e[k]); });
      var build = Object.assign({}, e.build || {}); delete build.src;
      BUILTIN[i] = { name: e.preset.name, line: e.preset.line, note: e.preset.note, builtin: true, soc: b.soc, run: run, build: build };
    }
  })();
  function saved() { if (!Array.isArray(X.tweakPresets)) X.tweakPresets = []; return X.tweakPresets; }
  function capture(m, parts) {
    var p = { name: "", at: Date.now() };
    if (parts.run && m) { p.run = {}; RUN_KEYS.forEach(function (k) { var v = (m.tune || {})[k]; if (v !== undefined && v !== "") p.run[k] = v; }); }
    if (parts.build) { var b = cfg(); p.build = JSON.parse(JSON.stringify(b)); delete p.build.env; delete p.build.driver; }
    if (parts.drivers) { p.env = JSON.parse(JSON.stringify(cfg().env)); p.driver = cfg().driver; }
    if (parts.guard && MeridianPage.need("chat.phonepage")) p.guard = MeridianPage.need("chat.phonepage").guard();
    if (parts.focus && X.focus) p.focus = JSON.parse(JSON.stringify(X.focus));
    return p;
  }
  /* -> what was applied, in words */
  function apply(p, m) {
    var did = [];
    if (p.run && m) { var r = {}; RUN_KEYS.forEach(function (k) { if (p.run[k] !== undefined) r[k] = p.run[k]; }); m.tune = Object.assign({}, m.tune || {}, r);   /* 3.0.37 only the options that still exist */ if (X.mesh.loaded === m.id) m.dirty = true; did.push("the settings of " + m.name); }
    if (p.build) { Object.assign(cfg(), p.build); did.push("the build"); }
    if (p.env || p.driver) { var b = cfg(); if (p.env) b.env = Object.assign({}, b.env, p.env); if (p.driver) b.driver = p.driver; b.envDirty = true; did.push("the drivers"); }
    if (p.guard) { if (MeridianPage.need("chat.phonepage") && MeridianPage.need("chat.phonepage").guardPut({ heat: p.guard.heat, safe: p.guard.safe })) did.push("Heat Guard"); else did.push("not Heat Guard (its limits live in Meridian Core, which did not answer)"); }
    if (p.focus) { X.focus = JSON.parse(JSON.stringify(p.focus)); did.push("Focus"); }
    saveX();
    return did;
  }
  function clean(o) {
    if (!o || typeof o !== "object") return null;
    var p = { name: String(o.name || "Imported").slice(0, 40), at: Date.now() };
    if (o.run && typeof o.run === "object") { p.run = {}; RUN_KEYS.forEach(function (k) { if (o.run[k] !== undefined) p.run[k] = typeof o.run[k] === "boolean" ? o.run[k] : String(o.run[k]).slice(0, 120); }); }
    if (o.build && typeof o.build === "object") { p.build = {}; all().forEach(function (it) { var v = o.build[it.k]; if (v === undefined) return;
      if (it.type === "bool") p.build[it.k] = !!v; else if (it.type === "multi") p.build[it.k] = (Array.isArray(v) ? v : []).filter(function (x) { return it.o.indexOf(x) >= 0; });
      else if (it.type === "sel") { if (it.o.some(function (x) { return x[0] === v; })) p.build[it.k] = v; } else p.build[it.k] = String(v).slice(0, 200); }); }
    if (o.env && typeof o.env === "object") { p.env = {}; RUNENV.forEach(function (e) { if (o.env[e.k] != null && e.rx.test(String(o.env[e.k]))) p.env[e.k] = String(o.env[e.k]); }); }
    if (DRIVERS.some(function (d) { return d[0] === o.driver; })) p.driver = o.driver;
    if (o.guard && o.guard.heat && o.guard.safe) p.guard = o.guard;
    if (o.focus && typeof o.focus === "object") p.focus = { gms: !!o.focus.gms, extras: !!o.focus.extras, auto: !!o.focus.auto };
    return p;
  }

  /* ---------------------------------------------------------------- the pages */
  var ui = { st: null, busy: false, msg: "", envMsg: "", presMsg: "", parts: { run: true, build: true, drivers: true, guard: false, focus: false }, poll: 0 };
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function drawer(key, title, sub, body, open) { return '<details class="pg-d tp-d" data-tpopen="' + key + '"' + (open || (ui.open && ui.open[key]) ? " open" : "") + '><summary><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</summary><div class="tp-in">' + body + '</div></details>'; }
  function field(it, b) {
    var v = b[it.k], help = it.d ? '<small>' + e(it.d) + '</small>' : '', tag = it.f ? '<code>' + e(it.f) + '</code>' : it.p ? '<code>pkg ' + e([].concat(it.p).join(" ")) + '</code>' : '';
    if (it.type === "bool") return '<label class="tp-row"><span>' + e(it.t) + tag + help + '</span><span class="pg-sw"><input type="checkbox" data-tpb="' + it.k + '"' + (v ? " checked" : "") + '><i></i></span></label>';
    if (it.type === "sel") return '<label class="tp-row tp-col"><span>' + e(it.t) + tag + help + '</span><select data-tpv="' + it.k + '">' + it.o.map(function (o) { return '<option value="' + e(o[0]) + '"' + (o[0] === v ? " selected" : "") + '>' + e(o[1]) + '</option>'; }).join("") + '</select></label>';
    if (it.type === "multi") return '<div class="tp-row tp-col"><span>' + e(it.t) + '</span><div class="tp-chips">' + it.o.map(function (o) { var on = v.indexOf(o) >= 0; return '<button type="button" class="tp-chip' + (on ? " on" : "") + '" data-tpm="' + it.k + '|' + o + '" aria-pressed="' + on + '">' + o + '</button>'; }).join("") + '</div></div>';
    return '<label class="tp-row tp-col"><span>' + e(it.t) + tag + help + '</span><input data-tpv="' + it.k + '" value="' + e(v) + '" placeholder="' + e(it.def || "") + '" autocapitalize="off" spellcheck="false"></label>';
  }
  function statusHtml() {
    var s = ui.st;
    if (!s) return '<p class="pg-note">Reading the last build…</p>';
    var head = s.state === "running" ? "Building since " + new Date(s.at).toLocaleTimeString() : s.state === "done" ? "Built " + new Date(s.at).toLocaleString() : s.state === "failed" ? "Failed (exit " + s.code + ")" : "No build yet";
    var step = (s.steps.filter(function (l) { return /^STEP/.test(l); }).pop() || "").replace("STEP ", ""), commit = (s.steps.filter(function (l) { return /^COMMIT/.test(l); }).pop() || "").replace("COMMIT ", "");
    return '<div class="tp-st ' + s.state + '"><b>' + e(head) + '</b><small>' + e([step && s.state === "running" ? "now: " + step : "", commit ? "commit " + commit : "", s.bins.filter(function (x) { return /^llama-/.test(x); }).length ? s.bins.filter(function (x) { return /^llama-/.test(x); }).join(", ") : ""].filter(Boolean).join(" · ")) + '</small></div>'
      + s.steps.filter(function (l) { return /^NOTE/.test(l); }).map(function (l) { return '<p class="pg-note">' + e(l.replace(/^NOTE /, "")) + '</p>'; }).join("")
      + (s.tail ? '<details class="pg-d"><summary><small class="pg-note" style="margin:0">Log (last lines)</small></summary><pre class="tp-pre">' + e(s.tail) + '</pre></details>' : '');
  }
  function buildPage() {
    var b = cfg(), pr = problems(b);
    var h = '<div class="pg-c tp-top"><div class="pg-ch"><span class="pg-tt"><b>Build llama.cpp</b><small>From source in Termux, with the switches you choose</small></span></div>' + statusHtml()
      + '<label class="tp-row"><span>Run my build<small>Every model start and speed test uses ~/.meridian/bin instead of the Termux package.</small></span><span class="pg-sw"><input type="checkbox" id="tpuse"' + (ui.st && ui.st.use ? " checked" : "") + (ui.st && ui.st.bins.indexOf("llama-server") >= 0 ? "" : " disabled") + '><i></i></span></label>'
      + (pr.length ? pr.map(function (x) { return '<p class="tp-bad">' + e(x) + '</p>'; }).join("") : '')
      + '<div class="x-btns"><button type="button" class="x-btn" id="tpbuild"' + (pr.length || (ui.st && ui.st.state === "running") || ui.busy ? " disabled" : "") + '>' + (ui.st && ui.st.state === "running" ? "Building…" : "Build now") + '</button>'
      + '<button type="button" class="x-btn ghost" id="tprefresh">Refresh</button></div>' + (ui.msg ? '<p class="pg-note">' + e(ui.msg) + '</p>' : '') + '</div>';
    CATS.forEach(function (c) {
      var on = c.items.filter(function (it) { return it.type === "bool" && b[it.k]; }).length;
      h += drawer("b-" + c.id, c.t, c.id === "src" ? e(b.ref) : c.id === "out" ? b.targets.length + " programs" : on + " on", c.items.map(function (it) { return field(it, b); }).join(""));
    });
    h += drawer("b-cmd", "The commands", "exactly what runs", '<pre class="tp-pre">' + e(script(b)) + '</pre>');
    return h;
  }
  function driversPage() {
    var b = cfg();
    var h = '<div class="pg-c"><div class="pg-ch"><span class="pg-tt"><b>Vulkan driver</b><small>Used by every model start, speed test and build check</small></span></div>'
      + DRIVERS.map(function (d) { return '<label class="tp-row tp-radio"><span>' + e(d[1]) + '<small>' + e(d[2]) + '</small></span><input type="radio" name="tpdrv" value="' + d[0] + '"' + (b.driver === d[0] ? " checked" : "") + '></label>'; }).join("") + '</div>';
    h += '<div class="pg-c"><div class="pg-ch"><span class="pg-tt"><b>llama.cpp at run time</b><small>Switches the backends read when they start; empty = their default</small></span></div>'
      + RUNENV.map(function (x) { return '<label class="tp-row tp-col"><span>' + e(x.t) + '<code>' + x.k + '</code><small>' + e(x.d) + '</small></span><input data-tpenv="' + x.k + '" value="' + e(b.env[x.k] || "") + '" autocapitalize="off" spellcheck="false"></label>'; }).join("") + '</div>';
    h += '<div class="x-btns"><button type="button" class="x-btn" id="tpenv"' + (ui.busy ? " disabled" : "") + '>' + (b.envDirty ? "Apply (changed)" : "Apply and check the GPU") + '</button></div>' + (ui.envMsg ? '<pre class="tp-pre">' + e(ui.envMsg) + '</pre>' : '');
    return h;
  }
  function presetsPage(m) {
    var list = BUILTIN.concat(saved());
    var row = function (p, i) {
      var parts = ["run", "build", "env", "guard", "focus"].filter(function (k) { return p[k] || (k === "env" && p.driver); }).map(function (k) { return { run: "model", build: "build", env: "drivers", guard: "Heat Guard", focus: "Focus" }[k]; });
      return '<div class="tp-pr"><span><b>' + e(p.name) + '</b><small>' + (p.builtin ? "Meridian · " : new Date(p.at).toLocaleDateString() + " · ") + e(parts.join(", ")) + '</small>' + (p.note ? '<small style="display:block;opacity:.8;margin-top:3px">' + e(p.note) + '</small>' : '') + '</span>'
        + '<button type="button" class="x-btn ghost" data-tpload="' + i + '">Load</button>' + (p.builtin ? '' : '<button type="button" class="pg-x" data-tpdel="' + (i - BUILTIN.length) + '" aria-label="Delete ' + e(p.name) + '">×</button>') + '</div>';
    };
    var h = '<div class="pg-c"><div class="pg-ch"><span class="pg-tt"><b>Save the setup you have now</b><small>' + (m ? "Model settings come from " + e(m.name) : "No model in focus: the model part is left out") + '</small></span></div>'
      + '<div class="tp-chips">' + [["run", "Model settings"], ["build", "Build"], ["drivers", "Drivers"], ["guard", "Heat Guard"], ["focus", "Focus"]].map(function (x) { var on = ui.parts[x[0]]; return '<button type="button" class="tp-chip' + (on ? " on" : "") + '" data-tppart="' + x[0] + '" aria-pressed="' + on + '">' + x[1] + '</button>'; }).join("") + '</div>'
      + '<div class="tp-save"><input id="tpname" placeholder="Name, e.g. Qwen 4B fast" maxlength="40" autocapitalize="sentences"><button type="button" class="x-btn" id="tpsave">Save</button></div></div>';
    h += '<div class="pg-c"><div class="pg-ch"><span class="pg-tt"><b>Presets</b><small>' + saved().length + ' yours · ' + BUILTIN.length + ' from Meridian · Load applies at once; a running model takes it on its next start</small></span></div>' + list.map(row).join("") + '</div>';
    h += drawer("p-share", "Export and import", "as text", '<textarea id="tpjson" rows="6" spellcheck="false" placeholder="Paste a preset here">' + e(saved().length ? JSON.stringify(saved()[saved().length - 1], null, 1) : "") + '</textarea><div class="x-btns"><button type="button" class="x-btn ghost" id="tpcopy">Copy the newest</button><button type="button" class="x-btn ghost" id="tpimport">Import</button></div>');
    if (ui.presMsg) h += '<p class="pg-note" role="status">' + e(ui.presMsg) + '</p>';
    return h;
  }

  /* ---------------------------------------------------------------- doing */
  function refresh(repaint) {
    if (typeof termuxFree === "function" && !termuxFree()) { if (repaint) repaint(); return; }
    MeridianEngines.script(STATUS, 10, { from: "models" }).then(function (r) { ui.st = parse(r.out); if (repaint) repaint(); if (ui.st.state === "running") schedule(repaint); });
  }
  function schedule(repaint) { clearTimeout(ui.poll); ui.poll = setTimeout(function () { if (typeof xsheet !== "undefined" && xsheet === "phone" && MeridianPage.need("chat.phonepage").section() === "build" && !document.hidden) refresh(repaint); }, 15000); }
  function wire(sec, repaint, m) {
    var $ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }, b = cfg();
    $("details[data-tpopen]").forEach(function (d) { d.addEventListener("toggle", function () { ui.open = ui.open || {}; ui.open[d.getAttribute("data-tpopen")] = d.open; }); });
    if (sec === "build") {
      if (!ui.st && !ui.busy) refresh(repaint);
      $("[data-tpb]").forEach(function (c) { c.onchange = function () { b[c.getAttribute("data-tpb")] = c.checked; saveX(); repaint(); }; });
      $("[data-tpv]").forEach(function (c) { c.onchange = function () { b[c.getAttribute("data-tpv")] = c.value.trim(); saveX(); repaint(); }; });
      $("[data-tpm]").forEach(function (c) { c.onclick = function () { var a = c.getAttribute("data-tpm").split("|"), l = b[a[0]], i = l.indexOf(a[1]); if (i >= 0) l.splice(i, 1); else l.push(a[1]); saveX(); repaint(); }; });
      var go = document.getElementById("tpbuild");
      if (go) go.onclick = function () {
        if (problems(b).length) return;
        mfConfirm("Build llama.cpp now?\n\nIt runs in Termux for many minutes (the first time up to half an hour) and keeps the phone awake. You can close Chat; the log is here when you come back.", { ok: "Build" }).then(function (ok) {
          if (!ok) return;
          ui.busy = true; ui.msg = "Starting in Termux…"; repaint();
          MeridianEngines.script(launch(script(b, cmpModel())), 15, { from: "models", kind: "build" }).then(function (r) {
            ui.busy = false; ui.msg = /STARTED/.test(r.out) ? "Building in Termux. This page reads the log every 15 seconds." : /BUSY/.test(r.out) ? "A build is already running." : "Termux did not start it: " + String(r.out || "no answer").slice(0, 200);
            refresh(repaint);
          });
        });
      };
      var rf = document.getElementById("tprefresh"); if (rf) rf.onclick = function () { ui.st = null; repaint(); refresh(repaint); };
      var use = document.getElementById("tpuse");
      if (use) use.onchange = function () {
        MeridianEngines.script(use.checked ? "mkdir -p $HOME/.meridian && touch $HOME/.meridian/use_build && echo ON" : "rm -f $HOME/.meridian/use_build && echo OFF", 10, { from: "models" }).then(function (r) {
          if (ui.st) ui.st.use = /ON/.test(r.out); ui.msg = ui.st && ui.st.use ? "Your build runs the models from the next start. Restart them to switch now." : "The Termux package runs the models again from the next start."; repaint();
        });
      };
    }
    if (sec === "drivers") {
      $('input[name="tpdrv"]').forEach(function (r) { r.onchange = function () { b.driver = r.value; b.envDirty = true; saveX(); repaint(); }; });
      $("[data-tpenv]").forEach(function (c) { c.onchange = function () { var k = c.getAttribute("data-tpenv"), x = RUNENV.filter(function (y) { return y.k === k; })[0], v = c.value.trim(); if (v && !x.rx.test(v)) { toast("Not a valid value for " + k); c.value = b.env[k] || ""; return; } if (v) b.env[k] = v; else delete b.env[k]; b.envDirty = true; saveX(); }; });
      var ap = document.getElementById("tpenv");
      if (ap) ap.onclick = function () {
        ui.busy = true; repaint();
        var pk = packages({ driver: b.driver, vulkan: true }).filter(function (p) { return /mesa|vulkan-tools|vulkan-loader-generic|^unzip$/.test(p) || (b.driver === "system" && p === "vulkan-loader-android"); });   /* System after RADV: Android's loader back */
        MeridianEngines.script((pk.length ? "for p in " + pk.join(" ") + '; do dpkg -s "$p" >/dev/null 2>&1 || { pkg install -y x11-repo >/dev/null 2>&1; pkg install -y "$p" >/dev/null 2>&1 || echo "NOTE $p is not in your repositories"; }; done\n' : "") + envScript(b), 120, { from: "models", kind: pk.length ? "download" : "light" }).then(function (r) {
          ui.busy = false;
          var out = String(r && r.out || "").trim(), applied = envApplied(r);
          b.envDirty = !applied; saveX();
          ui.envMsg = (applied ? "Runtime settings applied.\n" : "Could not apply the runtime settings; they remain marked as changed.\n")
            + (/NODRIVER|NOLOADER/.test(out) ? "The selected driver is not ready; Android's driver remains active.\n" : "")
            + (out || "Termux did not answer.") + (applied ? "\n\nModels started from now on use these settings." : "");
          repaint();
        });
      };
    }
    if (sec === "presets") {
      $("[data-tppart]").forEach(function (c) { c.onclick = function () { var k = c.getAttribute("data-tppart"); ui.parts[k] = !ui.parts[k]; repaint(); }; });
      var sv = document.getElementById("tpsave");
      if (sv) sv.onclick = function () {
        var nm = (document.getElementById("tpname").value || "").trim(); if (!nm) { toast("Give the preset a name"); return; }
        if (!Object.keys(ui.parts).some(function (k) { return ui.parts[k]; })) { toast("Choose what to save"); return; }
        var p = capture(m, ui.parts); p.name = nm.slice(0, 40);
        var l = saved(), at = l.findIndex(function (x) { return x.name === p.name; }); if (at >= 0) l[at] = p; else l.push(p);
        saveX(); ui.presMsg = "Saved \"" + p.name + "\"."; repaint();
      };
      $("[data-tpload]").forEach(function (c) { c.onclick = function () { var p = BUILTIN.concat(saved())[Number(c.getAttribute("data-tpload"))]; if (!p) return; var did = apply(p, m); ui.presMsg = "\"" + p.name + "\" loaded: " + (did.join(", ") || "nothing to change") + "." + (p.build ? " Build again to use the new build switches." : "") + (p.env || p.driver ? " Apply the drivers to use them." : ""); repaint(); }; });
      $("[data-tpdel]").forEach(function (c) { c.onclick = function () { var i = Number(c.getAttribute("data-tpdel")), p = saved()[i]; if (!p) return; mfConfirm("Delete the preset \"" + p.name + "\"?", { ok: "Delete", danger: true }).then(function (ok) { if (!ok) return; saved().splice(i, 1); saveX(); ui.presMsg = "Deleted."; repaint(); }); }; });
      var cp = document.getElementById("tpcopy"); if (cp) cp.onclick = function () { var t = document.getElementById("tpjson"); try { navigator.clipboard.writeText(t.value); } catch (x) { } toast("Copied"); };
      var im = document.getElementById("tpimport");
      if (im) im.onclick = function () { var o = null; try { o = JSON.parse(document.getElementById("tpjson").value); } catch (x) { o = null; } var p = clean(o); if (!p) { toast("That is not a preset"); return; } saved().push(p); saveX(); ui.presMsg = "Imported \"" + p.name + "\". Load it to use it."; repaint(); };
    }
  }

  W.TweaksPro = { status: STATUS, cats: CATS, drivers: DRIVERS, runEnv: RUNENV, builtin: BUILTIN, cfg: cfg, problems: problems, packages: packages, cmakeArgs: cmakeArgs, script: script, launch: launch, envScript: envScript, envApplied: envApplied,
    parse: parse, capture: capture, apply: apply, clean: clean, saved: saved, buildPage: buildPage, driversPage: driversPage, presetsPage: presetsPage, wire: wire };
})();
