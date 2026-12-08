/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */


/* 3.0.33 a seat's role preset (ports-page.js ROLE) on a 10-core Xclipse phone: cores and threads only where the model's own
   settings are empty */
function portTune(tu, m, port) {
  const big = xclipse() && (Number(navigator.hardwareConcurrency) || 0) >= 10;
  const r = window.MeridianPorts && MeridianPorts.role ? MeridianPorts.role(port, (m && m.tune) || {}, big) : {};
  return Object.keys(r).length ? Object.assign({}, tu, r) : tu;
}
function meshScript(m, o) {
  o = o || {};
  const port = o.port || MAIN_PORT, tu = o.tu || portTune(meshTuneFor(m), m, port);
  const ngl = meshNgl(m, tu);
  const kill = o.kill || killMain();
  return 'F=' + sq(meshPath(m.file)) + '\n'
    + '[ -f "$F" ] || { echo "MISSING $F"; exit 3; }\n'
    /* 3.0.00 the file itself says what it can do: an MTP head (nextn tensors) and MoE experts (*_exps tensors) */
    + 'HD=$(head -c 64000000 "$F" 2>/dev/null | grep -a -o -E "nextn\\.eh_proj|ffn_(gate|up)_exps" | sort -u | tr "\\n" " "); case "$HD" in *nextn*) MTPN=1;; *) MTPN=0;; esac; case "$HD" in *_exps*) MOEN=1;; *) MOEN=0;; esac\n'
    + (port === MAIN_PORT && !o.kill ? slotSaveBeforeKill() : '')
    + meshTs(tu)
    /* 3.0.30 no image projector: a local turn never carries images (startTurn says so to the model), so a --mmproj only
       took memory; a projector set on a model before is kept in its settings and not loaded */
    + 'MMF=""\n'
    + 'termux-wake-lock 2>/dev/null; ' + kill + 'sleep 1; mkdir -p ~/.meridian; L=' + (o.log || '~/.meridian/llama-server.log') + '\n'
    + llamaEnv(tu, port)
    /* 3.0.33 before the start: the llama-server that will run must know the file's architecture (general.architecture in the
       GGUF header); one that does not exits at once with "unknown model architecture", so say which build to use instead */
    + 'ARCH=$(head -c 1048576 "$F" 2>/dev/null | tr -c "a-z0-9_." "\\n" | awk \'f&&NF{print;exit} $0=="general.architecture"{f=1}\'); LB=$(command -v llama-server); AK=1\n'
    + 'if [ -n "$ARCH" ] && [ -n "$LB" ]; then AK=0; for f in "$LB" "$(dirname "$LB")/libllama.so" "$(dirname "$LB")/../lib/libllama.so"; do [ -f "$f" ] && grep -qaF "$ARCH" "$f" && AK=1; done; fi\n'
    + '[ "$AK" = 1 ] || { echo "ARCH_UNKNOWN $ARCH $LB"; exit 4; }\n'
    + (function () { const ad = o.noLora ? [] : meshAdapterSet(m); return ad.length
      ? 'LORA=""; for A in ' + ad.map(function (a) { return sq(a.file); }).join(" ") + '; do [ -f "$A" ] && LORA="${LORA:+$LORA,}$A" || echo "LORA_ABSENT $A"; done; LF=""; [ -n "$LORA" ] && LF="--lora-init-without-apply --lora $LORA"\n'
      : 'LF=""\n'; })()
    + 'NGL=' + ngl + '; BK=' + (ngl === 0 ? "cpu" : tu.backend === "hybrid" ? "cpu+gpu" : tu.backend === "gpu-ffn" ? "gpu+cpu(ffn)" : tu.backend === "gpu-attn" ? "gpu+cpu(attn)" : "gpu") + '; AUTO=' + (tu.backend === "auto" ? 1 : 0) + '; ' + (function () { const tf = thinkFlags(tu); return 'THINK=' + sq(tf[0]) + '; THINK2=' + sq(tf[1] || "") + '; THINK3=' + sq(tf[2] || ""); })() + '; LMOLD=' + sq(loadMode(tu, m).old) + '; OPT="' + meshOpts(tu, m).replace(/"/g, "") + '"\n'
    + specOpts(m, tu).sh + memOpts(m, tu)
    + 'start() { setsid nohup $TS llama-server -m "$F" $MMF $LF -ngl $NGL -t ' + tu.threads + ' -c ' + tu.ctx + ' --jinja $THINK $OPT $SPEC $MEM --host 127.0.0.1 --port ' + port + ' > $L 2>&1 < /dev/null & P=$!; }\n'
    /* every loaded adapter at global scale 0 right after the start (ids are the load order 0..n-1): some llama-server
       builds ignore --lora-init-without-apply, and a request without "lora" (Chat restarted while the server ran, so it
       has no ids) would run them all at 1. A request's own "lora" still overrides this. */
    + 'zl() { N=$(echo "$LORA" | tr "," "\\n" | grep -c .); J=""; k=0; while [ $k -lt $N ]; do J="${J:+$J,}{\\"id\\":$k,\\"scale\\":0}"; k=$((k+1)); done; curl -s -m 3 -X POST -H "Content-Type: application/json" -d "[$J]" http://127.0.0.1:' + port + '/lora-adapters >/dev/null 2>&1; }\n'
    + 'while :; do\n'
    + '  start; i=0\n'
    + '  while [ $i -lt 170 ]; do\n'
    + '    curl -s -m 2 http://127.0.0.1:' + port + '/health 2>/dev/null | grep -q ok && { echo READY; [ -n "$LF" ] && zl; [ -n "$LF" ] && echo "LORA_IDS $(curl -s -m 3 http://127.0.0.1:' + port + '/lora-adapters 2>/dev/null | tr -d "\\n")"; echo "BACKEND $BK"; echo "SPEC ${SPECT:-off}"; echo "MTP $MTPN"; V=$(grep -m1 -i "matrix cores" $L | sed "s/.*matrix cores/matrix cores/"); [ -n "$V" ] && echo "VKINFO $V"; N=$(curl -s -m 3 http://127.0.0.1:' + port + '/props 2>/dev/null | grep -o "n_ctx.:[0-9]*" | head -1 | grep -o "[0-9]*$"); [ -n "$N" ] && echo "NCTX $N"; ' + fwWatch(port) + 'exit 0; }\n'
    + '    kill -0 $P 2>/dev/null || break\n'
    + '    sleep 1; i=$((i+1))\n'
    + '  done\n'
    + '  [ $i -ge 170 ] && break\n'
    /* 3.0.00 optional groups go first, one at a time, before the adapters are blamed: speculative decoding (a build from
       before the rename gets its old draft flags), then the cache and disk options; the rest of the options stay */
    /* the flag llama-server refused, by name (see below); a group is blamed only when the flag is its own or none is named */
    + '  BAD=$(grep -m1 -oE "invalid argument: [^ ]+|handling argument .[^ ]+" $L | grep -oE -- "-[-A-Za-z0-9]+" | tail -1); OWN=0; case " $THINK $OPT " in *" $BAD "*) [ -n "$BAD" ] && OWN=1;; esac; case "$BAD" in -lm|--load-mode) OWN=1;; esac\n'
    + '  if [ -n "$SPEC" ] && [ "$OWN" = 0 ] && grep -qiE "unknown argument|invalid argument|unrecognized|invalid value|error while handling argument|has been removed|speculative|draft|mtp|ngram" $L; then\n'
    + '    if [ -n "$SPECMIN" ] && [ "$SPEC" != "$SPECMIN" ] && [ "$SPEC" != "$SPECOLD" ]; then SPEC="$SPECMIN"; echo "NOTE this llama-server refused the draft model settings (-ngld, -td, -Cd, -ctkd, --spec-draft-p-min); started with the draft model on its defaults"\n'
    + '    elif [ -n "$SPECOLD" ] && [ "$SPEC" != "$SPECOLD" ]; then SPEC="$SPECOLD"; echo "NOTE this llama-server is older than the speculative options; used its draft-model flags"; else SPEC=""; SPECT=off; echo "NOTE speculative decoding did not start with this llama-server or model; started without it (newer llama.cpp: Tweaks, Build)"; fi\n'
    + '    continue\n'
    + '  fi\n'
    + '  if [ -n "$MEM" ] && [ "$OWN" = 0 ] && grep -qiE "unknown argument|invalid argument|unrecognized|error while handling argument|cache-ram|slot-save|cpu-moe" $L; then MEM=""; echo "NOTE this llama-server does not know the cache or disk options; started without them"; continue; fi\n'
    /* 3.0.00 llama.cpp names the flag it refuses ("error: invalid argument: --x", "error while handling argument \"--x\"",
       common/arg.cpp): only that flag goes (or steps down to its older name), never the whole set, and before the adapters
       are blamed. Thinking steps down -rea off -> --reasoning-budget 0 -> the template switch, each with a NOTE. */
    + '  if [ -n "$BAD" ]; then\n'
    + '    case " $THINK " in *" $BAD "*) if [ -n "$THINK2" ]; then echo "NOTE this llama-server does not know $BAD; thinking set with $THINK2"; THINK="$THINK2"; THINK2="$THINK3"; THINK3=""; else THINK=""; echo "NOTE this llama-server does not know $BAD; started without a thinking flag (each answer still has a token cap)"; fi; continue;; esac\n'
    + '    case "$BAD" in -lm|--load-mode) OPT=$(echo " $OPT " | sed -E "s/ -lm [a-z+]+ / $LMOLD /"); echo "NOTE this llama-server is older than --load-mode; used $LMOLD"; continue;; esac\n'
    + '    case " $OPT " in *" $BAD "*) OPT=$(echo " $OPT " | sed -E "s/ $BAD( [^- ][^ ]*)? / /; s/^ +| +$//g"); echo "NOTE this llama-server does not know $BAD; started without it (the other options stay)"; continue;; esac\n'
    + '  fi\n'
    + '  if [ -n "$LF" ]; then LF=""; echo "NOTE the adapters did not load (another base or a bad file); started without them"; continue; fi\n'
    + '  if grep -q "requires flash_attn" $L; then\n'
    + '    case "$OPT" in *"-fa on"*) OPT=$(echo "$OPT" | sed -E "s/-ct[kv] [a-z0-9_]+//g"); echo "NOTE flash attention did not help; started with the f16 KV cache";; *) OPT="$(echo "$OPT" | sed -E "s/-fa [a-z]+//") -fa on"; echo "NOTE the quantized KV cache needs flash attention; turned it on";; esac\n'
    + '    continue\n'
    + '  fi\n'
    + '  if grep -qiE "unknown argument|invalid argument|unrecognized|invalid value|error while handling argument|has been removed" $L; then\n'

    + '    if [ -n "$OPT" ]; then OPT=""; echo "NOTE this llama-server does not know some options; started without them"; continue; fi\n'
    + '  fi\n'
    + '  if [ "$AUTO" = 1 ] && [ "$NGL" != 0 ]; then NGL=0; BK=cpu; echo "NOTE GPU did not start this model; using CPU"; continue; fi\n'
    + '  break\n'
    + 'done\n'
    + 'echo FAIL; tail -12 $L; exit 1';
}
function meshLoad(m) { return quietFirst().then(function () { return meshLoadNow(m); }); }
function meshLoadNow(m) {
  return new Promise(function (resolve) {
    if (live) { live.status = "Freeing RAM, then loading " + m.name + "…"; paint(); }
    meshFreeRam();
    startDetached(MAIN_PORT, meshScript(m), 900).then(function (res) {
      if (res.why) { resolve({ ok: false, msg: termuxWhy(res.why) || res.why }); return; }
      const out = String(res.out || "");
      if (/READY/.test(out)) { m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
        /* 3.0.00: what the server runs with: speculative decoding (method or off), the file's MTP head, the GPU's matrix cores;
           a chat saved before the restart can come back from disk, the new server's slot is empty */
        const sp = out.match(/SPEC (\S+)/), mt = out.match(/MTP (\d)/), vk = out.match(/VKINFO ([^\n]*)/);
        m.specOn = sp ? sp[1] : ""; m.mtp = mt ? Number(mt[1]) : -1; m.vkinfo = vk ? vk[1].slice(0, 120) : (m.vkinfo || ""); m.moeOn = /MOE experts/.test(out);
        if (/SLOT_SAVED/.test(out) && X.slotPending) { X.slotSaved = X.slotSaved || {}; X.slotSaved[X.slotPending] = Date.now(); const ks = Object.keys(X.slotSaved).sort(function (a, b) { return X.slotSaved[b] - X.slotSaved[a]; }); ks.slice(50).forEach(function (k) { delete X.slotSaved[k]; }); }
        X.slotChat = ""; X.slotPending = "";
        const nc = out.match(/NCTX (\d+)/); m.nctx = nc ? Number(nc[1]) : 0; m.ctxAsked = meshTuneFor(m).ctx; m.sig = tuneSig(meshTuneFor(m)); X.mesh.loaded = m.id; m.missing = false; m.ran = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU"; m.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); watchSay(m.name + " is running" + (m.ran ? " (" + m.ran + ")" : ""), "info"); resolve({ ok: true }); return; }
      X.mesh.loaded = ""; saveX();
      if (/MISSING/.test(out) && OLD_BUILTIN.indexOf(m.id) >= 0) { X.mesh.models = X.mesh.models.filter(function (x) { return x !== m; }); saveX(); resolve({ ok: false, missing: true, msg: m.name + " was a built-in example and its file is not on the phone, so it was removed from the list." }); }
      else if (/MISSING/.test(out)) { m.missing = true; saveX(); resolve({ ok: false, missing: true, msg: m.name + (": the file is not on the phone (" + meshPath(m.file) + "). Fix the path in Models, or remove it.") }); }
      else if (/ARCH_UNKNOWN/.test(out)) { const a = out.match(/ARCH_UNKNOWN (\S+) ?(\S*)/) || []; resolve({ ok: false, msg: m.name + ": the llama.cpp that would run it (" + (a[2] || "llama-server") + ") does not know its architecture, " + (a[1] || "?") + ". In Tweaks › Ports give this port a build preset (GPU or CPU build) and press Build now: a build from today's llama.cpp knows it." }); }
      else { watchSay(m.name + " did not start", "error"); if (window.MeridianMoE) MeridianMoE.failed(m.id); resolve({ ok: false, msg: m.name + " did not start." + "\n```\n" + (out || "(no answer from the start script)").slice(-1500) + "\n```" }); }
    });
  });
}
function roleScript(r, m) { return meshScript(m, { port: ROLES[r].port, log: ROLES[r].log, kill: killPort(ROLES[r].port), noMm: true }); }
/* one port's start script, the file Core runs to wake that port */
function startFile(port, sc) {
  const text = "#!/data/data/com.termux/files/usr/bin/sh\n# written by Meridian Chat: how port " + port + " starts; Chat runs it detached and Core runs it when a job needs this port (Tweaks › Framework)\n" + sc + "\n";
  return 'mkdir -p "$HOME/.meridian/ports/' + port + '"; printf %s ' + sq(btoa(unescape(encodeURIComponent(text)))) + ' | base64 -d > "$HOME/.meridian/ports/' + port + '/start.sh"\n';
}
function startDetached(port, sc, maxSec) {
  const D = '"$HOME/.meridian/ports/' + port + '"';
  const launch = wakeWrite() + startFile(port, sc) + 'cd ' + D + ' && rm -f start.out start.end && (setsid nohup sh -c \'sh start.sh > start.out 2>&1; echo "EXIT $?" > start.end\' > /dev/null 2>&1 < /dev/null &) && echo STARTED';
  return termuxRun(launch, 60).then(function (r) {
    if (!/STARTED/.test(String(r.out || ""))) { const why = String(r.out || "").trim() || "Termux did not take the start"; return { ok: false, out: why, why: why }; }
    startReads++;
    const t0 = Date.now(), max = (maxSec || 900) * 1000, me = { port: port, t0: t0 };
    starting.push(me); jobShow();
    let shown = 0;
    return new Promise(function (resolve) {
      const end = function (res) { startReads = Math.max(0, startReads - 1); const k = starting.indexOf(me); if (k >= 0) starting.splice(k, 1); jobShow(); resolve(res); };
      const step = function () {
        termuxRun('cd ' + D + ' 2>/dev/null || exit 0; cat start.end 2>/dev/null; echo ---OUT; tail -c 60000 start.out 2>/dev/null', 40, 0, true).then(function (q) {
          const t = String(q.out || ""), k = t.indexOf("---OUT\n"), st = k >= 0 ? t.slice(0, k).trim() : "", out = k >= 0 ? t.slice(k + 7) : "";
          const lines = out.split("\n"); if (/[^\n]$/.test(out) && !/^EXIT/.test(st)) lines.pop();
          if (lines.length > shown && window.MeridianPortWin && MeridianPortWin.say) MeridianPortWin.say(port, lines.slice(shown).filter(Boolean).join("\n"));
          shown = Math.max(shown, lines.length);
          if (/^EXIT/.test(st)) { end({ ok: true, out: out + "\n" + st.toLowerCase() }); return; }
          if (Date.now() - t0 > max) { end({ ok: false, out: out + "\nstill starting after " + Math.round(max / 1000) + " s" }); return; }
          setTimeout(step, 2000);
        });
      };
      setTimeout(step, 800);
    });
  });
}
/* start (or restart with another model or settings) one of them; one Termux job, like loading the main model */
function roleStart(r) {
  const m = roleModel(r);
  if (!m) return Promise.resolve({ ok: true });
  if (roleBusy) return Promise.resolve({ ok: false, msg: "Another model is starting." });
  roleBusy = r; meshFreeRam();
  return quietFirst().then(function () { return startDetached(ROLES[r].port, roleScript(r, m)); }).then(function (res) {
    roleBusy = "";
    const out = String(res.out || ""), p = pipeState();
    if (/READY/.test(out)) {
      const nc = out.match(/NCTX (\d+)/);
      p.up[r] = m.id; p.nctx[r] = nc ? Number(nc[1]) : 0; p.sig[r] = tuneSig(meshTuneFor(m)); p.ran[r] = /BACKEND cpu\+gpu/.test(out) ? "CPU+GPU" : /BACKEND cpu/.test(out) ? "CPU" : "GPU";
      /* its adapters' ids, so a line 2 turn in Chat names its adapter the way a line 1 turn does */
      m.loraIds = null; const li = out.match(/LORA_IDS (\[.*\])/); if (li) { try { const ids = {}; JSON.parse(li[1]).forEach(function (a) { if (a && a.path != null) ids[a.path] = a.id; }); m.loraIds = Object.keys(ids).length ? ids : null; } catch (e) { } }
      p.note = (out.match(/NOTE ([^\n]*)/) || [])[1] || ""; saveX(); brainSync();
      return { ok: true };
    }
    p.up[r] = ""; p.nctx[r] = 0;
    if (/MISSING/.test(out)) { m.missing = true; p.note = m.name + ": the file is not on the phone."; }
    else p.note = m.name + " did not start as " + ROLES[r].title + ". " + (out.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 200) || res.out || "");
    saveX(); brainSync();
    return { ok: false, msg: p.note };
  });
}
/* a start script that goes on after the server is up (tests): the ready line, whatever it prints (adapters, speculative,
   context), becomes "carry on". 3.0.00: 2.x matched only the old ready line, so after the adapters came the tests stopped
   at READY and never ran their request. */
function srvThen(sc) { return sc.replace(/echo READY;.*?exit 0;/, "OKSRV=1; break 2;").replace(/echo FAIL; tail -12 \$L; exit 1$/, '[ "$OKSRV" = 1 ] || { echo FAIL; tail -12 $L; exit 1; }'); }
