/* Meridian Chat 3.0.33: Tweaks › Ports (3.0.34: shown as port cards and port windows, port-windows.js; owners add ports). Every model port is its own pod in Termux, ~/.meridian/ports/<port>/:
     bin/        that port's own llama-server copy (source or Termux package); source-build runtime .so files are in lib/.
                 No port falls back to a global Termux PATH binary.
     build.json  which build preset it is (key, preset, commit, when)
     ensure.sh   generated only for an explicit Build now action: it checks/copies the selected shared build preset into
                 this port. Model starts do not compile in the background; they use the private binary already present
                 and return NOBUILD when it is missing.
     env         that port's driver and switches (sourced after the family ones, so the port's own win): Android's driver,
                 or RADV for Xclipse through a Khronos loader kept in ~/.meridian/drivers (nothing installed globally, so the
                 other ports keep Android's driver)
   Roles come from the port table (MeridianBus), not from numbers typed here:
     main Seat 1 · Master, helper Seat 2, cpu the CPU build (not a third seat), gpu the GPU build,
     embedding, reranker. The search index is not a llama pod, so it has no card.
   Live, per port, read from /proc (never estimated): the process, its memory in RAM (anonymous: KV and buffers) and mapped
   from the file (the weights), swap, and page reads from storage per second (on a MoE these are its experts coming in).
   chat.js llamaEnv(tu, port) adds the pod to every start of that port. */
(function (W) {
  "use strict";
  /* role presets: where each seat runs on a 10-core Exynos with an Xclipse GPU (the S26: cores 6-9 are the big
     ones). A preset fills only what the model's own settings leave empty; the start script's CFG line shows the result.
     Keyed by the server's name in the table, so a moved port keeps the same cores. */
  var CORES = { main: { cores: "6-9", threads: 4 }, helper: { cores: "6-9", threads: 4 }, cpu: { cores: "6-9", threads: 4 }, gpu: { cores: "6-9", threads: 4 }, embedding: { cores: "0-5", threads: 2 }, reranker: { cores: "0-5", threads: 2 } };
  /* main: the reasoning model, a mixture of experts larger than the memory, on the engine made for that (ports/8080/conf/engine.env) */
  var DEFNAME = { main: "moe", helper: "gpu", cpu: "cpu", gpu: "gpu", embedding: "cpu", reranker: "cpu" };
  var CARD = {
    main: { t: "Seat 1 · Master", d: "The MoE or any model, in real RAM. Its file is mapped (mmap), never locked, so the experts stay in the file and come in as needed." },
    helper: { t: "Seat 2 · Worker and backup", d: "Doctor, Fixer, code and Labs while it waits; Seat 1's backup when Seat 1 is down." },
    cpu: { t: "CPU build", d: "A small model on the CPU (format, judge). Not a third seat." },
    gpu: { t: "GPU build", d: "A small model on the GPU." },
    embedding: { t: "Embedding", d: "Turns text into vectors, so cards are found by meaning. The search index uses it." },
    reranker: { t: "Reranker", d: "Puts the cards the vectors found in order. The search index wakes it on the first search." }
  };
  var ROLE = {}, DEF = {}, PORTS = [], BASE = [], BUS = false;
  function role(port, raw, big) {
    refresh();
    var r = ROLE[port]; raw = raw || {}; if (!r || !big) return {};
    var out = {}; if (raw.cores === undefined || raw.cores === "") { out.cores = r.cores; if (raw.threads === undefined || raw.threads === "") out.threads = r.threads; }
    return out;
  }
  function readBus() {
    var B = W.MeridianBus;
    if (!B || typeof B.models !== "function") return null;
    var m = B.models();
    if (!m || !m.servers) return null;
    var keys = Object.keys(m.servers);
    if (!keys.length) return null;
    var out = [];
    keys.sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (k) {
      var s = m.servers[k];
      if (!s || s.role === "search") return;
      var card = CARD[s.name] || { t: s.name || ("Port " + k), d: s.what || "" };
      out.push({ port: Number(k), role: s.role, name: s.name, t: card.t, d: card.d });
    });
    return out;
  }
  function fillMaps() {
    Object.keys(ROLE).forEach(function (k) { delete ROLE[k]; });
    Object.keys(DEF).forEach(function (k) { delete DEF[k]; });
    PORTS.forEach(function (p) {
      if (CORES[p.name]) ROLE[p.port] = CORES[p.name];
      if (DEFNAME[p.name]) DEF[p.port] = DEFNAME[p.name];
    });
  }
  /* the llama pods, read when something asks (the bus may load after this file) plus ports the owner added */
  function refresh() {
    var b = readBus();
    if (b) { BASE = b; BUS = true; }
    PORTS.length = 0;
    BASE.forEach(function (p) { PORTS.push({ port: p.port, role: p.role, name: p.name, t: p.t, d: p.d }); });
    var x = xs(), want = x && Array.isArray(x.extraPorts) ? x.extraPorts : [];
    want.forEach(function (w) {
      var n = Number(w.port); if (!(n >= 1024 && n <= 65535)) return;
      if (PORTS.some(function (p) { return p.port === n; })) return;
      var roleName = ROLE_T[w.role] ? w.role : "chat";
      PORTS.push({ port: n, extra: true, role: roleName, name: "", t: String(w.name || "").trim() || ROLE_T[roleName], d: "Added by you: " + ROLE_T[roleName].toLowerCase() + "." });
    });
    PORTS.sort(function (a, b) { return a.port - b.port; });
    fillMaps();
    return PORTS;
  }
  /* ports the owner adds (Tweaks › Ports › New port): kept in X.extraPorts, each with its own pod */
  var ROLE_T = { chat: "Chat model", reranker: "Reranker", empty: "Empty seat" };
  function syncExtra() { return refresh(); }
  function addPort(port, role, name, preset) {
    var x = xs(), n = Number(port); if (!x) return "Chat's settings are not ready.";
    if (!(n >= 1024 && n <= 65535)) return "A port is a number from 1024 to 65535.";
    syncExtra(); if (PORTS.some(function (p) { return p.port === n; })) return "Port " + n + " is already there.";
    if (!Array.isArray(x.extraPorts)) x.extraPorts = [];
    x.extraPorts.push({ port: n, role: ROLE_T[role] ? role : "chat", name: String(name || "").slice(0, 40) });
    if (preset) { if (!x.portBuild || typeof x.portBuild !== "object") x.portBuild = {}; x.portBuild[n] = preset; }
    try { saveX(); } catch (e) {} syncExtra(); return "";
  }
  function removePort(port) {
    var x = xs(), n = Number(port); if (!x || !Array.isArray(x.extraPorts)) return;
    x.extraPorts = x.extraPorts.filter(function (w) { return Number(w.port) !== n; });
    if (x.portBuild) delete x.portBuild[n];
    try { saveX(); } catch (e) {} syncExtra();
  }
  function nextFree() {
    refresh();
    var floor = BUS ? 1024 : 8200;
    for (var n = floor; n < 9000; n++) if (!PORTS.some(function (p) { return p.port === n; })) return n;
    return 9000;
  }
  var DRV = "$HOME/.meridian/drivers", RADV = DRV + "/radv-xclipse", KHR = DRV + "/khronos";
  var ui = { st: {}, prev: {} };
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function known(p) { syncExtra(); return PORTS.some(function (x) { return x.port === Number(p); }); }
  function dir(p) { return "$HOME/.meridian/ports/" + Number(p); }

  /* what a port-aware local tool adds: the private executable and its own runtime libraries, then its driver env.
     Building is explicit (Build now); starting a model must never launch a background compiler as a side effect. */
  function env(port) {
    if (!known(port)) return "";
    var D = dir(port);
    return 'PD=' + D + '; if [ -x $PD/bin/llama-server ]; then export PATH="$PD/bin:$PATH" LD_LIBRARY_PATH="$PD/lib:$PD/bin${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"; fi; [ -f $PD/env ] && . $PD/env\n';
  }

  /* ---------------------------------------------------------------- build presets per port */
  var PROFILES = [["gpu", "GPU build (Vulkan)"], ["cpu", "CPU build (no Vulkan)"], ["moe", "Large MoE (ik_llama.cpp)"], ["mine", "My Build settings (Tweaks › Build)"], ["package", "Termux package (no build)"]];
  function xs() { try { return typeof X !== "undefined" ? X : null; } catch (x) { return null; } }
  function profile(port) {
    refresh();
    var x = xs(), v = x && x.portBuild && x.portBuild[port];
    return PROFILES.some(function (p) { return p[0] === v; }) ? v : DEF[port] || "package";
  }
  function setProfile(port, v) { var x = xs(); if (!x) return; if (!x.portBuild || typeof x.portBuild !== "object") x.portBuild = {}; x.portBuild[port] = v; try { saveX(); } catch (e) {} }
  function label(v) { var f = PROFILES.find(function (p) { return p[0] === v; }); return f ? f[1] : v; }
  /* the CMake settings of a preset: Tweaks › Build's defaults (or the owner's own, "mine"), always static and without the
     comparison, so a pod needs nothing outside its folder */
  function buildCfg(v) {
    var TP = MeridianPage.need("build.tweakspro"); if (!TP || v === "package") return null;
    var b = {};
    if (v === "mine") b = JSON.parse(JSON.stringify(TP.cfg()));
    else TP.cats.forEach(function (c) { c.items.forEach(function (it) { b[it.k] = Array.isArray(it.def) ? it.def.slice() : it.def; }); });
    if (v === "gpu") b.vulkan = true;
    if (v === "cpu") { b.vulkan = false; b.opencl = false; }
    if (v === "moe") { var EK = MeridianPage.need("build.enginesknown"), ik = EK && EK.list().filter(function (r) { return r.id === "ik-llama-cpp"; })[0]; if (!ik) return null; b.opencl = false; Object.assign(b, ik.set); }
    b.shared = false; b.dl = false; b.allvar = false; b.keep = false; b.fresh = false;
    /* 3.0.33 the presets never build native (SME: clang 21 crashes on the S26); the owner's own settings ("mine") decide */
    if (v !== "mine" && v !== "moe") { b.native = false; if (!b.arch) b.arch = "armv8.6-a+fp16"; }
    if (b.targets.indexOf("llama-server") < 0) b.targets.push("llama-server");
    return b;
  }
  function key(b) {
    var t = JSON.stringify([b.repo, b.ref, MeridianPage.need("build.tweakspro").cmakeArgs(b), b.targets.slice().sort(), b.cflags || ""]), h = 5381;
    for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function b64(t) { return btoa(unescape(encodeURIComponent(t))); }
  /* ensure.sh of a port; FORCE=1 (Build now) retries a failed build, REBUILD=1 builds the preset again from scratch.
     Every removal names its folder through ${P:?} or ${S:?}: an empty variable stops the script instead of removing /bin */
  function ensure(port) {
    var v = profile(port), P = dir(port), b = buildCfg(v), N = Number(port);
    if (!b) return '# port ' + N + ': ' + label(v) + '\nP=' + P + '\nrm -rf "${P:?}/bin" "${P:?}/build.json"; echo "OK port ' + N + ': ' + label(v) + '"\n';
    var K = key(b), S = "$HOME/.meridian/builds/" + K;
    var run = MeridianPage.need("build.tweakspro").script(b, null, { out: S + "/bin.new", bdir: "build-" + K });
    /* one build at a time (they share the source folder); bin.new becomes bin only when the build is done */
    var go = 'S=' + S + '\ncd "${S:?}" || exit 1\necho $$ > pid\nwhile ! mkdir $HOME/.meridian/builds/.lock 2>/dev/null; do echo "RUNNING $(date +%s) waiting" > state; sleep 20; done\n'
      + 'termux-wake-lock 2>/dev/null\necho "RUNNING $(date +%s)" > state\nrm -rf "${S:?}/bin.new"\nsh run.sh > log 2>&1; c=$?\n'
      /* 3.0.33 the build must run and stand alone: a program that names libllama.so is not static and is not taken */
      + 'if [ $c = 0 ] && [ -x bin.new/llama-server ] && grep -qa "libllama\\.so" bin.new/llama-server; then echo "NOTE not static: llama-server needs libllama.so; this build is not used" >> log; c=8; fi\n'
      + 'if [ $c = 0 ] && [ -x bin.new/llama-server ] && ! bin.new/llama-server --version >/dev/null 2>&1; then echo "NOTE the new llama-server does not start (--version); this build is not used" >> log; c=7; fi\n'
      + 'if [ $c = 0 ] && [ -x bin.new/llama-server ]; then rm -rf "${S:?}/bin"; mv bin.new bin; grep -m1 "^COMMIT" log | cut -d" " -f2 > commit; else [ $c = 0 ] && c=9; fi\n'
      + 'echo "EXIT $c $(date +%s)" > state\nrmdir $HOME/.meridian/builds/.lock 2>/dev/null\nrm -f pid\ntermux-wake-unlock 2>/dev/null\n';
    return '# port ' + N + ': ' + label(v) + ' (build ' + K + ')\n'
      + 'P=' + P + '; S=' + S + '; K=' + K + '; mkdir -p "$P" $HOME/.meridian/builds\n'
      + 'if [ "$REBUILD" = 1 ] && ! { [ -s "$S/pid" ] && kill -0 "$(cat "$S/pid")" 2>/dev/null; }; then rm -rf "${S:?}"; fi\n'
      + 'NOW=package; [ -x "$P/bin/llama-server" ] && NOW="its last own build"\n'
      + 'if [ -x "$P/bin/llama-server" ] && grep -q "\\"key\\":\\"$K\\"" "$P/build.json" 2>/dev/null; then echo "OK port ' + N + ': own build, ' + label(v) + '"; exit 0; fi\n'
      + 'if [ -x "$S/bin/llama-server" ]; then rm -rf "${P:?}/bin"; mkdir -p "$P/bin"; cp -f "$S"/bin/llama-* "$P/bin/"\n'
      + '  printf \'{"key":"%s","preset":"' + v + '","commit":"%s","at":%s}\' "$K" "$(cat "$S/commit" 2>/dev/null)" "$(date +%s)" > "$P/build.json"\n'
      + '  echo "OK port ' + N + ': own build, ' + label(v) + ' (copied in)"; exit 0; fi\n'
      + 'if [ -s "$S/pid" ] && kill -0 "$(cat "$S/pid")" 2>/dev/null; then echo "BUILDING port ' + N + ': ' + label(v) + ' is being built; this start uses $NOW"; exit 0; fi\n'
      + 'if grep -q "^EXIT [1-9]" "$S/state" 2>/dev/null && [ "$FORCE" != 1 ]; then echo "NOTE port ' + N + ': the last ' + label(v) + ' failed (log: $S/log); this start uses $NOW. Tweaks › Ports › Build now tries again."; exit 0; fi\n'
      + 'mkdir -p "$S"; echo ' + b64(run) + ' | base64 -d > "$S/run.sh"; echo ' + b64(go) + ' | base64 -d > "$S/go.sh"\n'
      + 'setsid nohup sh "$S/go.sh" > /dev/null 2>&1 < /dev/null &\n'
      + 'echo "BUILDING port ' + N + ': building ' + label(v) + ' now (once; ports with the same preset share it); this start uses $NOW, the next start uses the new build"\n';
  }
  function writeEnsure(port) { return 'mkdir -p ' + dir(port) + '; echo ' + b64(ensure(port)) + ' | base64 -d > ' + dir(port) + '/ensure.sh\n'; }

  /* one read for all ports: binary, build, driver, and the running server's memory and page reads */
  function statusScript() {
    return syncExtra().map(function (x) {
      var D = dir(x.port);
      return 'D=' + D + '; V=""; [ -x $D/bin/llama-server ] && V=$($D/bin/llama-server --version 2>&1 | grep -m1 -oE "version: [0-9]+ \\([0-9a-f]+\\)")\n'
        + 'B=$(tr -d "\\n" 2>/dev/null < $D/build.json); DR=$(sed -n "s/^# driver //p" $D/env 2>/dev/null | head -n 1)\n'
        + 'P=""; for p in $(pgrep -f \'^([^ ]*/)?((python[0-9.]*|linker64) ([^ ]*/)?)?llama-server( |$)\'); do tr "\\0" " " < /proc/$p/cmdline | grep -q -- "--port ' + x.port + ' " && P=$p; done\n'
        + 'R=""; [ -n "$P" ] && R=$(awk \'/^(RssAnon|RssFile|VmSwap):/ {printf "%s=%s ", $1, $2}\' /proc/$P/status; awk \'{print "majflt=" $12}\' /proc/$P/stat)\n'
        /* the file it runs and its context, from its own command line: what somebody else started is known too */
        + 'F=""; [ -n "$P" ] && F=$(tr "\\0" "\\n" < /proc/$P/cmdline | awk \'w=="-m"||w=="--model"{printf "model=%s ",$0} w=="-c"||w=="--ctx-size"{printf "ctx=%s ",$0} w=="-np"||w=="--parallel"{printf "np=%s ",$0} {w=$0}\')\n'
        /* and the model its preset names: Core or a command may have given the port another one while it slept */
        + 'W=$(sed -n "s/^MODEL=.\\(.*\\).$/\\1/p" $D/preset.env 2>/dev/null | head -n 1); [ -f "$W" ] && F="$F want=$W"\n'
        + (function () { var bc = buildCfg(profile(x.port)); if (!bc) return 'BS=""; ST=""\n'; var S = "$HOME/.meridian/builds/" + key(bc);
            return 'BS=$(head -n 1 ' + S + '/state 2>/dev/null); [ -x ' + S + '/bin/llama-server ] && BS="READY $BS"; ST=$(grep "^STEP" ' + S + '/log 2>/dev/null | tail -n 1)\n'; })()
        + 'echo "PORT|' + x.port + '|${V:-package}|${DR:-system}|${P:-}|$R $F|$BS;$ST|$B"';
    }).join("\n") + '\necho "TIME|$(date +%s)"';
  }
  function parse(out) {
    var t = 0, st = {};
    String(out || "").split("\n").forEach(function (l) {
      var f = l.split("|");
      if (f[0] === "TIME") t = Number(f[1]) || 0;
      if (f[0] !== "PORT") return;
      var mem = {}; String(f[5] || "").replace(/\b(\w+):?=(\d+)/g, function (_, k, v) { mem[k.replace(/:$/, "")] = Number(v); });
      var b = null; try { b = f.slice(7).join("|") ? JSON.parse(f.slice(7).join("|")) : null; } catch (x) { b = null; }
      var bs = String(f[6] || "").split(";"), w = bs[0] || "", stp = (bs[1] || "").replace(/^STEP /, "");
      var bst = /^READY/.test(w) ? "ready" : /^RUNNING/.test(w) ? "building" : /^EXIT [1-9]/.test(w) ? "failed" : "none";
      st[f[1]] = { bin: f[2], driver: f[3], pid: f[4] ? Number(f[4]) : 0, anon: mem.RssAnon || 0, file: mem.RssFile || 0, swap: mem.VmSwap || 0, majflt: mem.majflt || 0, build: b, bstate: bst, bstep: stp, waiting: /waiting/.test(w), model: (String(f[5] || "").match(/(?:^|\s)model=(\S+)/) || [])[1] || "", ctx: mem.ctx || 0, np: mem.np || 0, want: (String(f[5] || "").match(/(?:^|\s)want=(\S+)/) || [])[1] || "" };
    });
    Object.keys(st).forEach(function (p) {   /* page reads per second since the last read of the same process */
      var a = st[p], o = ui.prev[p];
      a.rate = o && o.pid === a.pid && t > o.t ? Math.max(0, Math.round((a.majflt - o.majflt) / (t - o.t))) : null;
      ui.prev[p] = { pid: a.pid, majflt: a.majflt, t: t };
    });
    return st;
  }

  /* the driver, one Termux job that says what it did */
  function useDriver(port, drv) {
    var D = dir(port);
    if (drv === "system") return 'set -e\nmkdir -p "' + D + '"\nprintf "# driver system\\n" > "' + D + '/env"\necho DONE';
    if (drv !== "radv") return 'echo "NODRIVER unknown driver"; exit 3';
    return 'set -e\nmkdir -p "' + D + '" "' + KHR + '" "' + RADV + '"\n'
      + 'Z=$(ls -t /sdcard/Download/radv-xclipse*.zip /sdcard/Download/*/radv-xclipse*.zip 2>/dev/null | head -n 1)\n'
      + 'if [ -n "$Z" ] && { [ ! -s "' + RADV + '/vulkan.radeon.so" ] || [ "$Z" -nt "' + RADV + '/vulkan.radeon.so" ]; }; then\n'
      + '  command -v unzip >/dev/null 2>&1 || pkg install -y unzip >/dev/null 2>&1\n'
      + '  T=$(mktemp -d "' + RADV + '/.extract.XXXXXX")\n'
      + '  if ! unzip -o -q "$Z" -d "$T"; then rm -rf "$T"; echo "NODRIVER bad RADV archive"; exit 3; fi\n'
      + '  S=$(find "$T" -type f -name vulkan.radeon.so | head -n 1)\n'
      + '  if [ -z "$S" ]; then rm -rf "$T"; echo "NODRIVER no vulkan.radeon.so in the archive"; exit 3; fi\n'
      + '  cp -f "$S" "' + RADV + '/vulkan.radeon.so.new"\n'
      + '  mv -f "' + RADV + '/vulkan.radeon.so.new" "' + RADV + '/vulkan.radeon.so"\n'
      + '  rm -rf "$T"; echo "UNPACKED $Z"\n'
      + 'fi\n'
      + '[ -s "' + RADV + '/vulkan.radeon.so" ] || { echo "NODRIVER put radv-xclipse*.zip in Download"; exit 3; }\n'
      + 'printf \'{"file_format_version":"1.0.0","ICD":{"library_path":"%s","api_version":"1.4.0"}}\' "' + RADV + '/vulkan.radeon.so" > "' + RADV + '/radv_icd.json"\n'
      + '[ -e "' + KHR + '/libvulkan.so" ] || { T=$(mktemp -d); (cd "$T" && apt download vulkan-loader-generic >/dev/null 2>&1 && dpkg -x vulkan-loader-generic*.deb x) && cp -a "$T"/x/data/data/com.termux/files/usr/lib/libvulkan.so* "' + KHR + '/"; rm -rf "$T"; }\n'
      + '[ -e "' + KHR + '/libvulkan.so" ] || { echo "NOLOADER apt download vulkan-loader-generic failed"; exit 3; }\n'
      + 'cat > "' + D + '/env" <<\'ENV\'\n# driver radv\nexport LD_LIBRARY_PATH="' + KHR + '\${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\nexport VK_ICD_FILENAMES="' + RADV + '/radv_icd.json"\nENV\n'
      + '(. "' + D + '/env"; command -v vulkaninfo >/dev/null && vulkaninfo --summary 2>/dev/null | grep -m2 -E "deviceName|driverName" || true)\necho DONE';
  }

  function mb(kb) { return kb ? (kb / 1024 >= 1024 ? (kb / 1048576).toFixed(1) + " GB" : Math.round(kb / 1024) + " MB") : "0"; }
  /* the build line: what runs now and where the preset's build stands */
  function bline(port, s) {
    var v = profile(port), now = s.bin && s.bin !== "package" ? "own build " + s.bin + (s.build && s.build.commit ? " · commit " + s.build.commit : "") : "the port's private Termux-package copy";
    if (v === "package") return "llama.cpp: the port's private Termux-package copy";
    var want = s.bstate === "ready" ? (s.build && s.build.preset === v ? "ready" : "ready, copied in at the next start")
      : s.bstate === "building" ? (s.waiting ? "waiting for another build" : "building" + (s.bstep ? ", step " + s.bstep : ""))
      : s.bstate === "failed" ? "the last build failed (Build now tries again)" : "not built yet: the next start builds it";
    return "llama.cpp now: " + now + " · " + label(v) + ": " + want;
  }
  /* 3.0.34 where a port's build writes (the port window shows it live): null for the Termux package */
  function buildLog(port) { var bc = buildCfg(profile(port)); if (!bc) return null; var S = "$HOME/.meridian/builds/" + key(bc); return { dir: S, log: S + "/log", state: S + "/state", key: key(bc) }; }
  /* the build and driver actions of a port, one Termux job each (Tweaks › Ports and the port window use the same) */
  function exitCode(r) {
    if (!r || !r.ok) return null;
    var m = String(r.out || "").match(/(?:^|\n)exit\s+(-?\d+)\s*$/);
    return m ? Number(m[1]) : null;
  }

  function act(port, a) {
    var bld = a === "now" || a === "re";
    var sc = bld ? writeEnsure(port) + (a === "re" ? "REBUILD=1 " : "") + "FORCE=1 sh " + dir(port) + "/ensure.sh" : useDriver(port, a);
    return MeridianEngines.script(sc, (a === "radv" ? 120 : 30) / 2, { from: "models" }).then(function (r) {
      if (!r.ok) return "Port " + port + ": action failed: " + (r.why || "Termux did not answer");
      var o = String(r && r.out || "").trim(), code = exitCode(r);
      if (code !== 0) return "Port " + port + ": action did not complete successfully" + (code == null ? " (no exit status)" : " (exit " + code + ")") + (o ? "\n" + o : "");
      return /NODRIVER|NOLOADER/.test(o) ? o.replace(/^(NODRIVER|NOLOADER) /m, "") : bld ? o.replace(/^(OK|BUILDING|NOTE) /m, "") : ("Port " + port + ": " + (o.replace(/\nDONE$/, "") || "done") + "\nIt takes effect at this port's next start.");
    });
  }
  function take(out) { if (/(^|\n)PORT\|/.test(String(out || ""))) { var n = parse(out); Object.keys(n).forEach(function (k) { ui.st[k] = n[k]; }); } return ui.st; }
  W.MeridianPorts = { syncExtra: syncExtra, addPort: addPort, removePort: removePort, nextFree: nextFree, ROLE_T: ROLE_T, dir: dir, label: label, bline: bline, buildLog: buildLog, act: act, take: take, st: function () { return ui.st; }, mb: mb, PORTS: PORTS, ROLE: ROLE, role: role, env: env, statusScript: statusScript, parse: parse, useDriver: useDriver, exitCode: exitCode, PROFILES: PROFILES, profile: profile, setProfile: setProfile, buildCfg: buildCfg, key: key, ensure: ensure, writeEnsure: writeEnsure, };
})(window);
