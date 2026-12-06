// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 75-75 (dir)
  function dir(p) { return "$HOME/.meridian/ports/" + Number(p); }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 77-85 (env)
  /* what every start of a port adds (chat.js llamaEnv): the pod's own binaries first on PATH, then its env */
  function env(port) {
    if (!known(port)) return "";
    var D = dir(port);
    /* 3.0.33 a pod's own build is static: nothing else's libraries may be on the path (the S26's MoE crash, 2026-12-05,
       was a new binary loading Termux's older libllama-server-impl.so); the driver's env adds back only the driver */
    return writeEnsure(port) + (Number(port) !== 8085 ? writeEnsure(8085) : "") + 'sh ' + D + '/ensure.sh\n'
      + 'PD=' + D + '; if [ -x $PD/bin/llama-server ]; then export PATH="$PD/bin:$PATH"; unset LD_LIBRARY_PATH; fi; [ -f $PD/env ] && . $PD/env\n';
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 91-94 (profile)
  function profile(port) {
    var x = xs(), v = x && x.portBuild && x.portBuild[port];
    return PROFILES.some(function (p) { return p[0] === v; }) ? v : DEF[port] || "package";
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 95-95 (setProfile)
  function setProfile(port, v) { var x = xs(); if (!x) return; if (!x.portBuild || typeof x.portBuild !== "object") x.portBuild = {}; x.portBuild[port] = v; try { saveX(); } catch (e) {} }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 97-111 (buildCfg)
  /* the CMake settings of a preset: Tweaks › Build's defaults (or the owner's own, "mine"), always static and without the
     comparison, so a pod needs nothing outside its folder */
  function buildCfg(v) {
    var TP = W.TweaksPro; if (!TP || v === "package") return null;
    var b = {};
    if (v === "mine") b = JSON.parse(JSON.stringify(TP.cfg()));
    else TP.cats.forEach(function (c) { c.items.forEach(function (it) { b[it.k] = Array.isArray(it.def) ? it.def.slice() : it.def; }); });
    if (v === "gpu") b.vulkan = true;
    if (v === "cpu") { b.vulkan = false; b.opencl = false; }
    b.shared = false; b.dl = false; b.allvar = false; b.keep = false; b.fresh = false;
    /* 3.0.33 the presets never build native (SME: clang 21 crashes on the S26); the owner's own settings ("mine") decide */
    if (v !== "mine") { b.native = false; if (!b.arch) b.arch = "armv8.6-a+fp16"; }
    if (b.targets.indexOf("llama-server") < 0) b.targets.push("llama-server");
    return b;
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 112-116 (key)
  function key(b) {
    var t = JSON.stringify([b.repo, b.ref, W.TweaksPro.cmakeArgs(b), b.targets.slice().sort(), b.cflags || ""]), h = 5381;
    for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return ("0000000" + h.toString(16)).slice(-8);
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 118-146 (ensure)
  /* ensure.sh of a port; FORCE=1 (Build now) retries a failed build, REBUILD=1 builds the preset again from scratch.
     Every removal names its folder through ${P:?} or ${S:?}: an empty variable stops the script instead of removing /bin */
  function ensure(port) {
    var v = profile(port), P = dir(port), b = buildCfg(v), N = Number(port);
    if (!b) return '# port ' + N + ': ' + label(v) + '\nP=' + P + '\nrm -rf "${P:?}/bin" "${P:?}/build.json"; echo "OK port ' + N + ': ' + label(v) + '"\n';
    var K = key(b), S = "$HOME/.meridian/builds/" + K;
    var run = W.TweaksPro.script(b, null, { out: S + "/bin.new", bdir: "build-" + K });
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

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 147-147 (writeEnsure)
  function writeEnsure(port) { return 'mkdir -p ' + dir(port) + '; echo ' + b64(ensure(port)) + ' | base64 -d > ' + dir(port) + '/ensure.sh\n'; }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 149-161 (statusScript)
  /* one read for all ports: binary, build, driver, and the running server's memory and page reads */
  function statusScript() {
    return syncExtra().map(function (x) {
      var D = dir(x.port);
      return 'D=' + D + '; V=""; [ -x $D/bin/llama-server ] && V=$($D/bin/llama-server --version 2>&1 | grep -m1 -oE "version: [0-9]+ \\([0-9a-f]+\\)")\n'
        + 'B=$(tr -d "\\n" 2>/dev/null < $D/build.json); DR=$(sed -n "s/^# driver //p" $D/env 2>/dev/null | head -n 1)\n'
        + 'P=""; for p in $(pgrep -x llama-server); do tr "\\0" " " < /proc/$p/cmdline | grep -q -- "--port ' + x.port + ' " && P=$p; done\n'
        + 'R=""; [ -n "$P" ] && R=$(awk \'/^(RssAnon|RssFile|VmSwap):/ {printf "%s=%s ", $1, $2}\' /proc/$P/status; awk \'{print "majflt=" $12}\' /proc/$P/stat)\n'
        + (function () { var bc = buildCfg(profile(x.port)); if (!bc) return 'BS=""; ST=""\n'; var S = "$HOME/.meridian/builds/" + key(bc);
            return 'BS=$(head -n 1 ' + S + '/state 2>/dev/null); [ -x ' + S + '/bin/llama-server ] && BS="READY $BS"; ST=$(grep "^STEP" ' + S + '/log 2>/dev/null | tail -n 1)\n'; })()
        + 'echo "PORT|' + x.port + '|${V:-package}|${DR:-system}|${P:-}|$R|$BS;$ST|$B"';
    }).join("\n") + '\necho "TIME|$(date +%s)"';
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 162-180 (parse)
  function parse(out) {
    var t = 0, st = {};
    String(out || "").split("\n").forEach(function (l) {
      var f = l.split("|");
      if (f[0] === "TIME") t = Number(f[1]) || 0;
      if (f[0] !== "PORT") return;
      var mem = {}; String(f[5] || "").replace(/(\w+):?=(\d+)/g, function (_, k, v) { mem[k.replace(/:$/, "")] = Number(v); });
      var b = null; try { b = f.slice(7).join("|") ? JSON.parse(f.slice(7).join("|")) : null; } catch (x) { b = null; }
      var bs = String(f[6] || "").split(";"), w = bs[0] || "", stp = (bs[1] || "").replace(/^STEP /, "");
      var bst = /^READY/.test(w) ? "ready" : /^RUNNING/.test(w) ? "building" : /^EXIT [1-9]/.test(w) ? "failed" : "none";
      st[f[1]] = { bin: f[2], driver: f[3], pid: f[4] ? Number(f[4]) : 0, anon: mem.RssAnon || 0, file: mem.RssFile || 0, swap: mem.VmSwap || 0, majflt: mem.majflt || 0, build: b, bstate: bst, bstep: stp, waiting: /waiting/.test(w) };
    });
    Object.keys(st).forEach(function (p) {   /* page reads per second since the last read of the same process */
      var a = st[p], o = ui.prev[p];
      a.rate = o && o.pid === a.pid && t > o.t ? Math.max(0, Math.round((a.majflt - o.majflt) / (t - o.t))) : null;
      ui.prev[p] = { pid: a.pid, majflt: a.majflt, t: t };
    });
    return st;
  }
