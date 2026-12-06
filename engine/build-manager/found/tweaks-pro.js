// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 200-206 (launch)
  function launch(body) {
    var wrap = 'cd ' + BLD + '\necho $$ > pid\ntermux-wake-lock 2>/dev/null\necho "RUNNING $(date +%s)" > state\nsh run.sh > log 2>&1; c=$?\necho "EXIT $c $(date +%s)" > state\nrm -f pid\ntermux-wake-unlock 2>/dev/null\n';
    return "mkdir -p " + BLD + " && cd " + BLD + "\n"
      + 'if [ -s pid ] && kill -0 "$(cat pid)" 2>/dev/null; then echo BUSY; exit 0; fi\n'
      + "echo " + b64(body) + " | base64 -d > run.sh\necho " + b64(wrap) + " | base64 -d > go.sh\n"
      + "setsid nohup sh go.sh > /dev/null 2>&1 < /dev/null &\necho STARTED";
  }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 208-213 (parse)
  function parse(out) {
    var p = String(out || "").split("---\n"), st = (p[0] || "").trim(), m = st.match(/^(RUNNING|EXIT) (\d+)(?: (\d+))?/);
    var steps = (p[1] || "").split("\n").filter(Boolean);
    return { state: m ? (m[1] === "RUNNING" ? "running" : m[2] === "0" ? "done" : "failed") : "none", code: m && m[1] === "EXIT" ? Number(m[2]) : null,
      at: m ? Number(m[1] === "RUNNING" ? m[2] : m[3]) * 1000 : 0, steps: steps, tail: (p[2] || "").trim(), use: /USE yes/.test(p[3] || ""), bins: (p[3] || "").replace(/USE yes\s*/, "").trim().split(/\s+/).filter(Boolean) };
  }

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 159-175 (compare)
  function compare(b, c) {
    var ts = c.cores && SAFE.test(c.cores) ? 'command -v taskset >/dev/null 2>&1 && TS="taskset -c ' + c.cores + '"' : "true";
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

// found: clean-meridian@26d29d4 apps/chat/web/tweaks-pro.js lines 148-158 (cmpModel)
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
