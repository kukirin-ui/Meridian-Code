/* Meridian Chat: the Phone page. One page for this phone and the local model:
   - names and sensors come from Meridian Core (its helper reads getprop and /sys/class/thermal); nothing is guessed
     before Core answers;
   - Heat Guard pauses the local model at a limit and Safeguard resumes it (Termux owns llama-server, so Termux sends the
     STOP and CONT signals); with Safeguard off the answer stops instead;
   - CPU clusters as the kernel lists them (one per cpufreq policy): ticked clusters are where llama-server runs
     (Termux starts it with taskset);
   - memory, the model that answers, every llama.cpp setting of that model, and Fit check as a sub-page;
   - Framework (3.0.37): how each port is kept (always, on demand, by hand) and the processes that use them (chat.js);
   - Speed test of the model in focus and of every ladder model, with the last result next to it.
   It uses Chat's own state and helpers (chat.js); it adds no second store. */
(function () {
  "use strict";
  var pg = { core: null, busy: false, at: 0, timer: 0, open: {} };
  var PROPS = ["ro.product.marketname", "ro.product.vendor.marketname", "ro.config.marketing_name", "ro.product.manufacturer", "ro.product.model",
    "ro.soc.manufacturer", "ro.soc.model", "ro.hardware.chipname", "ro.board.platform", "ro.build.version.release"];
  /* 2.6.58: with core-telemetry.js Chat reads only the phone's name (once); every temperature comes from Core's tlm.phone.
     The thermal read below is only for an older Core that does not publish tlm.phone. */
  var NAME_ONLY = 'echo "PROP|' + PROPS.map(function (p) { return "$(getprop " + p + ")"; }).join("|") + '"\n';
  var READ = 'echo "PROP|' + PROPS.map(function (p) { return "$(getprop " + p + ")"; }).join("|") + '"\n'
    + 'dumpsys thermalservice 2>/dev/null | grep -o "Temperature{mValue=[^}]*}"\n'
    + 'for z in /sys/class/thermal/thermal_zone*; do t=$(cat $z/temp 2>/dev/null) || continue; echo "Z|$(cat $z/type 2>/dev/null)|$t"; done';
  /* Android's thermal service (adb shell may read it on every phone; /sys/class/thermal is closed on many): its types */
  var HAL_TYPE = { 0: "cpu", 1: "gpu", 2: "batt", 3: "skin", 9: "npu", 13: "soc" };
  var KEYS = [["batt", "Battery", "bat"], ["cpu", "CPU", "chip"], ["gpu", "GPU", "gpu"], ["ap", "AP", "layers"]];
  var RANGE = { heat: { batt: [30, 65], cpu: [50, 100], gpu: [50, 100], ap: [45, 95] }, safe: { batt: [25, 60], cpu: [40, 95], gpu: [40, 95], ap: [35, 90] } };

  function hasCore() { try { return MeridianCap.has("shell"); } catch (e) { return false; } }

  /* ---------- readings from Core ---------- */
  function cel(raw) { var v = Number(String(raw).trim()); if (!isFinite(v)) return null; if (Math.abs(v) >= 1000) v = v / 1000; else if (Math.abs(v) >= 150) v = v / 10; return v > -30 && v < 150 ? Math.round(v * 10) / 10 : null; }
  /* 2.6.58: Core is the suite's one telemetry reader (tlm.phone, core-telemetry.js); this page reads the sensors itself only
     when Core does not publish (an older Core, or its helper is off). The phone's name is read once. */
  function tlm() { return window.MeridianTelemetry ? MeridianTelemetry.fresh() : null; }
  function zonesNow() {
    var d = tlm(); if (d && d.zones) return d.zones.map(function (z) { return [z.n, z.t, z.type]; });
    if (pg.core && pg.core.zones && pg.core.zones.length) return pg.core.zones;
    return pg.local && Date.now() - pg.local.at < 30000 ? pg.local.zones : [];
  }
  /* 3.0.00: live readings follow the model. Off by default; while a model runs (or always, or only on this page, as the owner
     picks in Tweaks) Chat asks Core to read every 10 s. Without Core it reads /sys/class/thermal itself (the same files and the
     same app permission Termux would have, without taking Termux's job slot); phones that close those files show nothing then. */
  var LIVE = [["model", "While a model runs"], ["always", "Always"], ["page", "Only on this page"]];
  function liveMode() { var m = X.liveRead; return m === "always" || m === "page" ? m : "model"; }
  function modelUp() { try { return !!(X.mesh && X.mesh.loaded) || (typeof anyRoleUp === "function" && anyRoleUp()); } catch (e) { return false; } }
  function liveWanted() { var m = liveMode(); return xsheet === "phone" || m === "always" || (m === "model" && modelUp()); }
  function readLocal() {
    if (typeof sys !== "function") return;
    var zs = [], miss = 0;
    for (var i = 0; i < 96 && miss < 4; i++) {
      var dir = "/sys/class/thermal/thermal_zone" + i + "/", ty = sys(dir + "type").trim();
      if (!ty) { miss++; continue; }
      miss = 0; var t = cel(sys(dir + "temp")); if (t != null) zs.push([ty, t]);
    }
    pg.local = { at: Date.now(), zones: zs };
  }
  /* Chat reads the files itself only when Core gives nothing: no Core, or Core silent for 8 s (helper off, older Core) */
  function needLocal() {
    if (tlm() || (pg.core && pg.core.zones && pg.core.zones.length)) return false;
    return !hasCore() || Date.now() - (pg.liveSince || Date.now()) > 8000;
  }
  function liveTick() {
    var on = liveWanted();
    if (window.MeridianTelemetry) MeridianTelemetry.want(on);
    if (!on || document.hidden) { pg.liveSince = 0; return; }
    if (!pg.liveSince) pg.liveSince = Date.now();
    /* Core gets 8 s to publish; without Core (or with Core silent) Chat reads the files itself */
    if (needLocal()) readLocal();
  }
  setInterval(liveTick, 10000);
  function readCore(cb) {
    if (!hasCore() || pg.busy) { if (cb) cb(); return; }
    var viaCore = !!(window.MeridianTelemetry && (tlm() || Date.now() - (pg.t0 || (pg.t0 = Date.now())) < 8000));   /* Core gets 8 s to answer */
    if (viaCore && pg.core && pg.core.props && pg.core.props["ro.product.model"]) { if (cb) cb(); return; }   /* no second reader */
    pg.busy = true;
    MeridianExec.run(viaCore ? NAME_ONLY : READ, "shell", function (r) {
      pg.busy = false; pg.at = Date.now();
      var out = String((r && r.out) || ""), c = { props: {}, zones: [], hal: [] }, seen = {};
      out.split("\n").forEach(function (l) {
        var h = l.match(/mValue=(-?[\d.]+), mType=(-?\d+), mName=([^,}]+)/);
        /* 2.6.58: dumpsys thermalservice lists "Cached temperatures" (old) before "Current temperatures from HAL": the last
           reading of a sensor is the live one (the first one kept the numbers frozen) */
        if (h) { var nm = h[3].trim(), tv = Number(h[1]); if (tv > -30 && tv < 150) { if (seen[nm] != null) c.hal[seen[nm]] = [nm, Math.round(tv * 10) / 10, Number(h[2])]; else { seen[nm] = c.hal.length; c.hal.push([nm, Math.round(tv * 10) / 10, Number(h[2])]); } } return; }
        var f = l.split("|");
        if (f[0] === "PROP") PROPS.forEach(function (p, i) { c.props[p] = String(f[i + 1] || "").trim(); });
        else if (f[0] === "Z" && f[1]) { var t = cel(f[2]); if (t != null) c.zones.push([f[1].trim(), t]); }
      });
      if (c.hal.length) c.zones = c.hal.map(function (z) { return [z[0], z[1], z[2]]; }).concat(c.zones);
      if (c.props["ro.product.model"] || c.zones.length) pg.core = c;
      if (cb) cb();
    });
  }
  /* the highest reading of one kind: Android's own type when the thermal service gave one, else the zone's name */
  function maxOf(rx, not, kind) {
    var zs = zonesNow(), typed = zs.filter(function (z) { return z[2] != null && HAL_TYPE[z[2]] === kind; }), best = null;
    (typed.length ? typed : zs.filter(function (z) { return z[2] == null && rx.test(z[0]) && !(not && not.test(z[0])); })).forEach(function (z) { if (best == null || z[1] > best) best = z[1]; });
    return best;
  }
  function apZone() {
    var zs = zonesNow();
    var z = zs.filter(function (z) { return /^ap$|^ap[_ -]|ap_?therm/i.test(z[0]); });
    if (!z.length) z = zs.filter(function (z) { return z[2] === 3 || z[2] === 13 || (z[2] == null && /^(soc|skin)|skin|soc_?therm/i.test(z[0])); });
    return z.length ? z.slice().sort(function (a, b) { return b[1] - a[1]; })[0] : null;
  }
  function temps() {
    /* 2.6.58: Android's thermal service (type battery) first; the app's own battery reading only when it is missing, and only
       when it makes sense once scaled (some phones report tenths, some hundredths: 140 °C was a hundredths value read as tenths) */
    var b = tlm() && tlm().battery != null ? tlm().battery : maxOf(/^bat|battery/i, /sub/i, "batt");
    if (b == null) try { var v = Number(MeridianPhone.batteryTemp()); [v, v / 10, v / 100].some(function (x) { if (x >= 5 && x <= 80) { b = Math.round(x * 10) / 10; return true; } return false; }); } catch (e) { }
    var ap = apZone();
    return { batt: b, cpu: maxOf(/cpu|big|mid|little|prime|cluster|silver|gold|tsens/i, /gpu|ddr|batt|g3d/i, "cpu"), gpu: maxOf(/gpu|g3d|mali|adreno|kgsl/i, null, "gpu"), ap: ap ? ap[1] : null, apName: ap ? (/^ap/i.test(ap[0]) ? "AP" : (ap[2] === 3 || /skin/i.test(ap[0])) ? "Skin" : "SoC") : "AP" };
  }
  function deviceName() {
    var p = (pg.core && pg.core.props) || {}; if (!p["ro.product.model"]) return "";
    var mk = p["ro.product.marketname"] || p["ro.product.vendor.marketname"] || p["ro.config.marketing_name"];
    var man = p["ro.product.manufacturer"] || ""; man = man.charAt(0).toUpperCase() + man.slice(1);
    return mk ? (mk.toLowerCase().indexOf(man.toLowerCase()) === 0 ? mk : man + " " + mk) : (man + " " + p["ro.product.model"]).trim();
  }
  /* the family from the code Android reports, the code itself in brackets: "Exynos (s5e9955)", "Snapdragon (SM8750)" */
  function socName() {
    var p = (pg.core && pg.core.props) || {}, man = p["ro.soc.manufacturer"] || "";
    var s = p["ro.soc.model"] || p["ro.hardware.chipname"] || p["ro.board.platform"] || "";
    if (/exynos/i.test(s)) return s.replace(/exynos\s*/i, "Exynos ");
    var fam = /^s5e\d/i.test(s) ? "Exynos" : /^(sm|sdm|msm)\d/i.test(s) ? "Snapdragon" : /^mt\d/i.test(s) ? "MediaTek" : /qualcomm|qti/i.test(man) ? "Snapdragon" : /samsung/i.test(man) ? "Exynos" : /mediatek/i.test(man) ? "MediaTek" : "";
    return fam ? fam + (s && fam.toLowerCase() !== s.toLowerCase() ? " (" + s + ")" : "") : (s || man);
  }

  /* ---------- Heat Guard and Safeguard settings ----------
     3.0.00: the limits are the owner's, for the whole family: they live in Core (prm.suite) and every app follows the same
     ones. Chat keeps its own copy (X.guard) so it still guards without Core; with Core, Core's values win, a change here goes
     to Core (Core keeps Safeguard 2 °C under Heat Guard), and a change made in Core or another app arrives here. The first
     time Core is there and has no limits yet, Chat hands it the ones the owner already set here. */
  var guardPushed = false;
  function mindApi() { return window.MeridianMind && typeof MeridianMind.suite === "function" ? MeridianMind : null; }
  function adoptGuard(s) { ["heat", "safe"].forEach(function (side) { if (s && s[side]) X.guard[side] = Object.assign({}, X.guard[side], s[side]); }); }
  function guardToCore(side) {
    var m = mindApi(); if (!m) return;
    var o = {}; o[side] = X.guard[side];
    var r = m.setSuite(o); if (r && r.ok) adoptGuard(r);
  }
  function guard() {
    if (!X.guard) {
      var old = meshTune().heatC;
      X.guard = { heat: { on: !!old, batt: old || 45, cpu: 85, gpu: 80, ap: 75 }, safe: { on: true, batt: 38, cpu: 70, gpu: 65, ap: 60 } };
    }
    var m = mindApi(), s = m ? m.suite() : null;
    if (s && s.heat && s.safe) adoptGuard(s);
    else if (m && !guardPushed) { guardPushed = true; var r = m.setSuite({ heat: X.guard.heat, safe: X.guard.safe }); if (r && r.ok) adoptGuard(r); }
    return X.guard;
  }
  function guardSet(side, k, v) {
    var g = guard(), r = RANGE[side][k]; v = Math.max(r[0], Math.min(r[1], Math.round(Number(v))));
    g[side][k] = v;
    if (side === "heat" && g.safe[k] > v - 2) g.safe[k] = Math.max(RANGE.safe[k][0], v - 2);
    if (side === "safe" && v > g.heat[k] - 2) g.safe[k] = g.heat[k] - 2;
    saveX();
    guardToCore(side);
  }

  /* ---------- the model in focus: the one chosen, else the loaded one, else the smallest ---------- */
  function focus() {
    var ms = meshModels();
    return ms.find(function (m) { return m.id === X.mesh.lock; }) || ms.find(function (m) { return m.id === X.mesh.loaded; }) || ms.slice().sort(bySize)[0] || null;
  }
  /* the quantization in the file name: two files of one model (Q4_K_M and Q8_0) have the same name in the list */
  function qOf(m) { return ((String(m && m.file || "").match(/(I?Q\d_[A-Z0-9_]+|Q\d_\d|F16|BF16|F32)/i) || [])[1] || "").toUpperCase(); }
  /* which model the llama.cpp settings card edits: every model in use (the one that answers, the fixer, the helper, the
     judge) has its own full settings; one chip per model, named by the jobs it does */
  function llamaGroups() {
    var g = [];
    /* 3.0.34 named by port; a port the owner added brings its model too */
    var extra = window.MeridianPortWin ? MeridianPortWin.extraModels() : [];
    [[String(MAIN_PORT), fixerModel()], [String(ROLES.helper.port), roleModel("helper")], [String(ROLES.judge.port), roleModel("judge")]].concat(extra, [["Chat", focus()]]).forEach(function (x) {
      if (!x[1]) return; var have = g.filter(function (y) { return y.m.id === x[1].id; })[0];
      if (have) have.jobs.push(x[0]); else g.push({ m: x[1], jobs: [x[0]] });
    });
    return g;
  }
  function llamaModel() { var g = llamaGroups(), w = g.filter(function (x) { return x.m.id === pg.llamaFor; })[0]; return (w || g[0] || { m: null }).m; }

  /* ---------- pieces ---------- */
  /* 2.6.13: a card that folds (Tweaks has no long scroll of everything at once); open state is kept per key */
  function card(icon, title, sub, tail, body) { return '<section class="pg-c"><div class="pg-ch"><span class="pg-ic">' + svg(icon) + '</span><span class="pg-tt"><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (tail || "") + '</div>' + body + '</section>'; }
  function tempsHtml(t) {
    var chip = function (icon, name, v, lim) { return v == null ? "" : '<span class="pg-t' + (lim && v >= lim ? " hot" : "") + '">' + svg(icon) + '<em>' + name + '</em><b>' + Math.round(v) + '°</b></span>'; };
    var g = guard();
    return chip("bat", "Battery", t.batt, g.heat.batt) + chip("chip", "CPU", t.cpu, g.heat.cpu) + chip("gpu", "GPU", t.gpu, g.heat.gpu) + chip("layers", t.apName, t.ap, g.heat.ap);
  }

  /* 3.0.00 the thread sweep: llama-bench at 1, 2, 4, 6, 8... threads, then Threads (writing) and Prompt threads (reading)
     are set to the fastest of each */
  /* 2.6.58: "Cluster 0-3: Now 1300 · Limit 2000 of 2000 MHz", the same words as Core and Gaming (MClock); the cap is never
     called max. 45ce482 had dropped these lines and the GPU clock from Chat's phone panel. */
  /* 2.6.19: the model board. No system picker: three slots on top (1 answers in Chat and fixes first, 2 looks at a
     failed fix anew, 3 decides last), and every model in the list is one row with its own 1 2 3 boxes and an ×.
     Ticking a number puts that model there (a model holds one number); × takes it off the list, the file stays. */
  function slotOf(m) {
    var p = pipeState(), f = fixerModel();
    if (f && f.id === m.id) return 1; if (p.helper === m.id) return 2; if (p.judge === m.id) return 3; return 0;
  }
  function slotModel(n) { return n === 1 ? fixerModel() : pipeModel(pipeState()[n === 2 ? "helper" : "judge"]); }
  function slotUp(n, m) {
    if (!m) return false; var p = pipeState();
    return n === 1 ? X.mesh.loaded === m.id : p.up[n === 2 ? "helper" : "judge"] === m.id;
  }
  function slotState(n, m) {
    if (!m) return "empty"; if (m.missing) return "file not found";
    if (slotUp(n, m)) return "running · :" + (8079 + n);
    return roleBusy === (n === 2 ? "helper" : n === 3 ? "judge" : "") ? "starting…" : "off";
  }
  function setSlot(m, n) {
    var p = pipeState(), cur = slotOf(m);
    if (n === 1 && pickSend && (draft || "").trim() && window.__useLocal) { p.fixer = m.id; saveX(); window.__useLocal(m); return; }
    /* 2.6.58: a model shown as 1 only because it is loaded (fixerModel's fallback) is not chosen yet: a tap on its 1 chooses it
       (before, the tap "cleared" a choice that did not exist and the router kept sending to another model) */
    if (n === 1 && cur === 1 && p.fixer !== m.id && X.mesh.lock !== m.id) cur = 0;
    else if (cur === 1) { p.fixer = ""; X.mesh.lock = ""; } else if (cur === 2) p.helper = ""; else if (cur === 3) p.judge = "";
    if (n && n !== cur) {
      if (n === 1) { p.fixer = m.id; setChoice("local"); X.mesh.lock = m.id; }
      else p[n === 2 ? "helper" : "judge"] = m.id;
    }
    p.note = ""; saveX(); pipeSync();
    paint();
  }
  function shortQ(m) { var q = qOf(m); return q ? q.replace(/^Q(\d)_K_M$/, "Q$1_K_M") : ""; }
  function modelCard() {
    refreshKeyFlag();
    var ms = meshModels().slice().sort(bySize), sc = X.mesh.scan || {}, online = X.choice === "online";
    var slots = [1, 2, 3].map(function (n) {
      var m = slotModel(n), up = slotUp(n, m);
      return '<button type="button" class="pg-slot' + (m ? " on" : "") + (up ? " up" : "") + '" data-pgslot="' + n + '" aria-label="Slot ' + n + (m ? ": " + esc(m.name) : ", empty") + '">'
        + '<i>' + n + '</i><b>' + (m ? esc(m.name) : "—") + '</b><small>' + (m ? esc(shortQ(m) ? shortQ(m) + " · " : "") : "") + esc(slotState(n, m)) + '</small></button>';
    }).join("");
    var PW = window.MeridianPortWin, h = PW ? PW.cards() : '<div class="pg-slots">' + slots + '</div>';
    /* 2.6.58: the context llama-server really has and the last answer's prompt size, for the loaded model (the old phone panel had them) */
    var lm = meshModels().find(function (m) { return m.id === X.mesh.loaded; });
    if (lm) h += '<p class="pg-note" id="xctxline">Context: ' + (lm.nctx ? lm.nctx + " tokens (read from llama-server; setting " + meshTuneFor(lm).ctx + ")" : "not read yet (setting " + meshTuneFor(lm).ctx + ")") + '</p>'
      + '<p class="pg-note" id="xpromptline">Last answer: ' + (lm.lastPrompt ? lm.lastPrompt.tokens + " prompt tokens" + (lm.lastPrompt.exact ? " (from llama-server)" : " (from the reply's token count)") : "no token count yet") + '</p>';
    if (keyPresent || online) h += '<div class="pg-chat"><span>Chat answers with</span><div class="pg-seg"><button type="button" data-pgchat="local" class="' + (online ? "" : "on") + '">1</button><button type="button" data-pgchat="online" class="' + (online ? "on" : "") + '"' + (typeof ONLINE_OFF !== "undefined" && ONLINE_OFF ? ' aria-disabled="true" title="' + esc(ONLINE_OFF) + '"' : "") + '>Online' + (typeof ONLINE_OFF !== "undefined" && ONLINE_OFF ? " (off)" : "") + '</button></div></div>';
    h += ms.map(function (m) {
      var i = X.mesh.models.indexOf(m), n = slotOf(m), b = benchLast(m), q = shortQ(m), up = n && slotUp(n, m);
      /* 3.0.00 no speed test of its own yet: the speed predicted from what other models really did on this phone (speed-predict.js) */
      var pr = !b && !m.missing && window.MeridianSpeed ? window.MeridianSpeed.predict(m) : null;
      var tags = [q, m.bytes ? (m.bytes / 1073741824).toFixed(1) + " GB" : paramsOf(m) + "B", b ? benchFmt(b.tg) + " tok/s" : pr && !pr.measured ? "≈" + benchFmt(pr.tg) + " tok/s predicted (" + pr.backend + ")" : pr ? benchFmt(pr.tg) + " tok/s" : "", m.missing ? "file not found" : ""].filter(Boolean);
      return '<div class="pg-mrow' + (n ? " on" : "") + (m.missing ? " miss" : "") + '"><button type="button" class="pg-mname" data-pgset="' + esc(m.id) + '" aria-label="Settings of ' + esc(m.name) + '">'
        + '<b>' + (up ? '<em class="pg-dot"></em>' : '') + esc(m.name) + '</b><small>' + tags.map(esc).join(" · ") + '</small><small class="pg-path">' + esc(meshPath(m.file).replace(/\/[^\/]*$/, "").replace(TERMUX_HOME, "~")) + '</small></button>'
        + '<div class="pg-nums' + (PW ? " pw-nums" : "") + '">' + (PW ? PW.numButtons(m, i) : [1, 2, 3].map(function (k) { return '<button type="button" class="pg-num' + (n === k ? " on" : "") + '" data-pgnum="' + i + '|' + k + '" aria-pressed="' + (n === k) + '" aria-label="' + esc(m.name) + ' as ' + k + '"' + (m.missing ? " disabled" : "") + '>' + k + '</button>'; }).join(""))
        + '<button type="button" class="pg-x" data-pgrm="' + i + '" aria-label="Remove ' + esc(m.name) + ' from the list">×</button></div></div>';
    }).join("");
    if (!ms.length) h += '<p class="pg-note">No model in the list yet. The folder button finds the .gguf files on this phone.</p>';
    var found = foundList();
    if (found.length) h += '<details class="pg-d tp-d" data-pgopen="found"' + (pg.open.found ? " open" : "") + '><summary><b>Found on this phone</b><small>' + found.length + ' not in the list · tap to see</small></summary><div class="tp-in">' + found.map(function (x) {
      return '<div class="pg-mrow add"><span class="pg-mname"><b>' + esc(x.f.path.replace(/^.*\//, "").replace(/\.gguf$/i, "")) + '</b><small>' + (x.f.bytes / 1073741824).toFixed(1) + ' GB</small><small class="pg-path">' + esc(x.f.path.replace(/\/[^\/]*$/, "").replace(TERMUX_HOME, "~")) + '</small></span>'
        + '<div class="pg-nums"><button type="button" class="pg-add" data-pgadd="' + x.i + '">+ Add</button></div></div>';
    }).join("") + '</div></details>';
    if (sc.msg) h += '<p class="pg-note">' + esc(sc.msg) + '</p>';
    var f = fixerModel();
    h += '<div class="x-btns"><button type="button" class="x-btn ghost" id="xmscan"' + (sc.busy ? " disabled" : "") + '>' + (sc.busy ? "Looking…" : "Find models") + '</button><button type="button" class="x-btn ghost" id="pgfit">Fit check</button>'
      + (f ? '<button type="button" class="x-btn ghost" data-xmbench="' + X.mesh.models.indexOf(f) + '"' + (benchBusy ? " disabled" : "") + '>' + (benchBusy === f.id ? "Testing…" : "Speed test 1") + '</button>' : '') + '</div>';
    if (f && fixerStale(f)) h += '<p class="pg-note">1 runs with older settings than the ones shown.</p><div class="x-btns"><button type="button" class="x-btn" id="pgrestart1">Restart 1 with the new settings</button></div>';
    h += missingNote();
    return card("bolt", PW ? "Ports" : "Models", PW ? "tap a port to open its window · " + ms.length + " models on the phone" : ms.length + " in the list · tap a name for its settings", "", h);
  }
  /* the last speed test of one model: writing and reading tok/s, then the settings it ran with (llama-bench in Termux) */

  /* files found on the phone that are not in the list yet: offered in every model picker as "add: name", picking adds them */
  function foundList() {
    var sc = X.mesh.scan || {};
    return (sc.list || []).map(function (f, i) { return { f: f, i: i }; }).filter(function (x) { return !/mmproj/i.test(x.f.path) && !meshModels().some(function (m) { return meshPath(m.file) === x.f.path; }); });
  }
  /* "add:<i>" -> the model added from the last scan (or already in the list), else null */
  function addFound(v) {
    var f = ((X.mesh.scan || {}).list || [])[Number(String(v).slice(4))]; if (!f) return null;
    var have = meshModels().find(function (m) { return meshPath(m.file) === f.path; });
    if (!have) { addModel(f.path, "", f.bytes); have = meshModels().find(function (m) { return meshPath(m.file) === f.path; }); }
    return have || null;
  }
  function missingNote() {
    var n = meshModels().filter(function (m) { return m.missing; }).length;
    return n ? '<p class="pg-note">' + n + ' model' + (n > 1 ? "s" : "") + ' in the list ' + (n > 1 ? "are" : "is") + ' no longer on the phone.</p><div class="x-btns"><button type="button" class="x-btn ghost" id="pgrmmiss">Remove ' + (n > 1 ? "them" : "it") + ' from the list</button></div>' : '';
  }

  /* ---------- Focus (2.6.15): Gaming's Isolate for the models. Every running app is force-stopped through Core's shell
     except Termux (the models run there), the Meridian apps, what Android needs (System UI, phone, keyboard, launcher,
     WebView, Bluetooth, media) and, unless turned off, Play services. Only apps the user installed are stopped,
     plus the Samsung and system extras when ticked. The RAM it gave back is measured. ---------- */
  var FOCUS_KEEP = ["com.termux", "com.termux.api", "com.termux.x11", "com.termux.boot", "com.android.systemui", "com.android.phone", "com.android.server.telecom",
    "com.android.webview", "com.google.android.webview", "com.google.android.trichromelibrary", "com.samsung.android.honeyboard", "com.sec.android.app.launcher",
    "com.android.providers.media", "com.android.bluetooth", "com.samsung.android.networkstack", "com.android.networkstack"];
  var FOCUS_GMS = ["com.google.android.gms", "com.google.android.gsf", "com.android.vending"];
  var FOCUS_EXTRAS = ["com.samsung.android.bixby.agent", "com.samsung.android.app.spage", "com.samsung.android.app.tips", "com.sec.android.app.shealth", "com.samsung.android.voc",
    "com.sec.android.app.samsungapps", "com.sec.android.app.sbrowser", "com.google.android.youtube", "com.google.android.gm", "com.google.android.googlequicksearchbox",
    "com.android.chrome", "com.google.android.apps.photos", "com.samsung.android.app.sharelive", "com.samsung.android.visionintelligence", "com.facebook.services", "com.facebook.appmanager"];
  function focusOpt() { if (!X.focus || typeof X.focus !== "object") X.focus = { gms: true, extras: true, auto: false }; return X.focus; }
  function focusScript(o) {
    var keep = FOCUS_KEEP.concat(o.gms ? FOCUS_GMS : []).join(" "), extra = (o.extras ? FOCUS_EXTRAS.join(" ") : "") + (o.gms ? "" : " " + FOCUS_GMS.join(" "));
    return [
      "KEEP=' " + keep + " '",
      'IME=$(settings get secure default_input_method 2>/dev/null | cut -d/ -f1); HP=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME 2>/dev/null | tail -n1 | cut -d/ -f1)',
      'KEEP="$KEEP $IME $HP "',
      'STOPOK=" $(pm list packages -3 2>/dev/null | cut -d: -f2 | tr "\\n" " ") ' + extra + ' "',
      'B=$(grep MemAvailable /proc/meminfo | awk \'{print $2}\'); N=0',
      'for p in $(ps -A -o NAME 2>/dev/null | grep -E "^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+" | sed "s/:.*//" | sort -u); do',
      '  case "$p" in com.meridian.*) continue;; esac',
      '  case "$KEEP" in *" $p "*) continue;; esac',
      '  case "$STOPOK" in *" $p "*) am force-stop "$p" 2>/dev/null && N=$((N+1));; esac',
      'done',
      'sleep 2; A=$(grep MemAvailable /proc/meminfo | awk \'{print $2}\'); echo "FOCUS $N $B $A"'
    ].join("\n");
  }
  /* -> Promise<{ ok, msg }>; also run before any model loads when "Quiet the phone" is on (chat.js quietFirst) */
  function focusRun() {
    return new Promise(function (resolve) {
      if (!hasCore()) { resolve({ ok: false, msg: "Focus needs Meridian Core running (open Core, start the helper)." }); return; }
      pg.focusBusy = true;
      MeridianExec.run(focusScript(focusOpt()), "shell", function (r) {
        pg.focusBusy = false;
        var m = String((r && r.out) || "").match(/FOCUS (\d+) (\d+) (\d+)/);
        var msg = m ? "Stopped " + m[1] + " app" + (m[1] === "1" ? "" : "s") + " · " + (Math.max(0, m[3] - m[2]) / 1048576).toFixed(2) + " GB back · " + (m[3] / 1048576).toFixed(1) + " GB free"
          : "Core did not run Focus" + (r && r.why ? ": " + r.why : ".");
        pg.focusMsg = msg; resolve({ ok: !!m, msg: msg });
      });
    });
  }
  window.PhoneFocus = { run: focusRun, auto: function () { return !!focusOpt().auto; } };

  /* 3.0.32 one drawer of settings: its title, what is set inside it, open or closed as the owner left it */

  /* every model: in the mesh or not, what it answers, speed test, move, copy, remove; adding and downloading (chat.js) */
  /* "models" is the old Local models: Ports with Model files open (3.0.35) */
  function open(section) { pg.open[section] = true; if (section === "models") { X.tweaksSec = "models"; pg.fp = "files"; } }
  /* 3.0.35 Tweaks in five places, each on one screen without scrolling (the owner's rule):
       Ports       the ports as tiles (each opens its window) and the models on the phone
       llama.cpp   everything llama.cpp is, for one port at a time: Run, Build, Drivers, Presets (tweaks-llama.js)
       Auto-tweak  real tests that find the fastest setup
       Framework   how each port is kept, started and put to sleep, the processes that use them (3.0.37), and the MoE master
       Guard       heat limits, resuming, and quieting the phone before a model loads
     The CPU, Memory and Phone sections are gone: a port's RAM, swap and cores are in its window (State), its cores are a
     setting of its own (llama.cpp › Run), and the temperatures stay at the top of every place. The old section names still
     lead to the place that now has them. */
  var SECS = [["models", "Ports"], ["llama", "llama.cpp"], ["auto", "Auto-tweak"], ["pipe", "Framework"], ["guard", "Guard"]];
  var OLD = { ports: ["models"], cpu: ["models"], mem: ["models"], phone: ["models"], run: ["llama", "run"], build: ["llama", "build"], drivers: ["llama", "drivers"], presets: ["llama", "presets"],
    search: ["llama", "run", 8085], heat: ["guard"], focus: ["guard"] };
  function sec() {
    var s = X.tweaksSec, o = OLD[s];
    if (o) { s = X.tweaksSec = o[0]; if (o[1]) X.llamaSeg = o[1]; if (o[2]) X.llamaPort = o[2]; }
    return SECS.some(function (x) { return x[0] === s; }) ? s : "models";
  }
  /* the pieces: a title with its outline, a row with its glowing line, a toggle */
  function tt(t, aside, tail) { return '<div class="tw-t"><b>' + esc(t) + '</b>' + (aside ? '<span>' + esc(aside) + '</span>' : '') + (tail || '') + '</div>'; }
  function row(name, sentence, ctrl, k) { return '<div class="tw-opt' + (sentence ? "" : " tight") + '"' + (k ? ' data-twk="' + k + '"' : '') + '><div class="tw-l"><b>' + esc(name) + '<em class="tw-ok">✓ saved</em></b>' + (sentence ? '<span>' + esc(sentence) + '</span>' : '') + '</div>' + ctrl + '</div>'; }
  function tog(attr, on) { return '<label class="tw-tg"><input type="checkbox" ' + attr + (on ? " checked" : "") + '><i></i></label>'; }
  function fpPanel(t, sub, body) { return '<div class="tw-fp" role="dialog" aria-label="' + esc(t) + '"><div class="tw-fph"><div><b>' + esc(t) + '</b><span>' + esc(sub) + '</span></div><button type="button" class="tw-x" data-pgfpx="1" aria-label="Close">×</button></div><div class="tw-fpb2">' + body + '</div></div>'; }

  /* ---------- Ports: the ports as tiles, the models on the phone ---------- */
  function portsHome() {
    refreshKeyFlag();
    var PWi = window.MeridianPortWin, ms = meshModels().slice().sort(bySize), online = X.choice === "online", f = fixerModel(), found = foundList();
    var h = PWi ? PWi.cards({ mini: true }) : "";
    if (keyPresent || online) h += '<div class="tw-opt tight"><div class="tw-l"><b>Chat answers with</b></div><div class="tw-seg two sm"><button type="button" data-pgchat="local" class="' + (online ? "" : "on") + '">' + MAIN_PORT + '</button><button type="button" data-pgchat="online" class="' + (online ? "on" : "") + '"' + (typeof ONLINE_OFF !== "undefined" && ONLINE_OFF ? ' aria-disabled="true" title="' + esc(ONLINE_OFF) + '"' : "") + '>Online' + (typeof ONLINE_OFF !== "undefined" && ONLINE_OFF ? " (off)" : "") + '</button></div></div>';
    h += tt("On this phone", ms.length + " models · tap a port number to put one there");
    h += '<div class="tw-models">' + ms.map(function (m) {
      var i = X.mesh.models.indexOf(m), b = benchLast(m);
      /* a measured speed, or the one predicted from what other models really did here, always saying which (speed-predict.js) */
      var pr = !b && !m.missing && window.MeridianSpeed ? window.MeridianSpeed.predict(m) : null;
      var tags = [shortQ(m), m.bytes ? (m.bytes / 1073741824).toFixed(1) + " GB" : paramsOf(m) + "B", b ? benchFmt(b.tg) + " tok/s" : pr && !pr.measured ? "≈" + benchFmt(pr.tg) + " tok/s predicted (" + pr.backend + ")" : pr ? benchFmt(pr.tg) + " tok/s" : "", m.missing ? "file not found" : ""].filter(Boolean);
      return '<div class="tw-m' + (m.missing ? " miss" : "") + '"><div class="tw-l"><b>' + esc(m.name) + '</b><span>' + esc(tags.join(" · ")) + '</span></div>'
        + '<div class="tw-nums">' + (PWi ? PWi.numButtons(m, i) : "") + '<button type="button" class="tw-x" data-pgrm="' + i + '" aria-label="Remove ' + esc(m.name) + ' from the list">×</button></div></div>';
    }).join("") + (!ms.length ? '<p class="tw-note">No model in the list yet. Find models looks for .gguf files on this phone.</p>' : '') + '</div>';
    var sc = X.mesh.scan || {};
    h += '<div class="tw-foot"><div class="tw-acts"><button type="button" class="tw-b" id="xmscan"' + (sc.busy ? " disabled" : "") + '>' + (sc.busy ? "Looking…" : "Find models") + '</button>'
      + (found.length ? '<button type="button" class="tw-b pri" data-pgfp="found">' + found.length + ' found</button>' : '')
      + '<button type="button" class="tw-b" id="pgfit">Fit check</button>'
      + (f ? '<button type="button" class="tw-b" data-xmbench="' + X.mesh.models.indexOf(f) + '"' + (benchBusy ? " disabled" : "") + '>' + (benchBusy === f.id ? "Testing…" : "Speed test") + '</button>' : '')
      + '<button type="button" class="tw-b" data-pgfp="files">Model files</button></div>'
      + (sc.msg ? '<p class="tw-note">' + esc(sc.msg) + '</p>' : '') + (meshModels().some(function (m) { return m.missing; }) ? missingNote() : '') + '</div>';
    if (pg.fp === "found") h += fpPanel("Found on this phone", found.length + " .gguf files not in the list", found.map(function (x) {
      return '<div class="tw-m"><div class="tw-l"><b>' + esc(x.f.path.replace(/^.*\//, "").replace(/\.gguf$/i, "")) + '</b><span>' + (x.f.bytes / 1073741824).toFixed(1) + ' GB · ' + esc(x.f.path.replace(/\/[^\/]*$/, "").replace(TERMUX_HOME, "~")) + '</span></div><button type="button" class="tw-b" data-pgadd="' + x.i + '">Add</button></div>';
    }).join(""));
    if (pg.fp === "files") { var tu = meshTune(); h += fpPanel("Model files", "rename, move, download, per chat",
      row("Smallest model first", "With Auto, each message goes to the smallest model that can do it.", tog('id="xmauto"', tu.auto)) + '<div class="tw-legacy">' + meshListBody() + '</div>'); }
    return h;
  }

  /* ---------- Guard: heat, resuming, a quiet phone ---------- */
  function tiles(side) {
    var g = guard(), s = g[side], t = temps();
    return '<div class="tw-tiles' + (s.on ? "" : " off") + '">' + KEYS.map(function (k) {
      var key = k[0], now = t[key], label = key === "ap" ? t.apName : k[1];
      return '<div class="tw-tile"><span>' + esc(label) + '</span><b id="pgv-' + side + key + '">≤ ' + s[key] + '°C</b>'
        + '<div class="tw-pm"><button type="button" data-pgpm="' + side + '|' + key + '|-1" aria-label="Lower ' + esc(label) + '">−</button><button type="button" data-pgpm="' + side + '|' + key + '|1" aria-label="Higher ' + esc(label) + '">+</button></div>'
        + '<small>' + (now == null ? "not read" : "now " + Math.round(now) + "°") + '</small></div>';
    }).join("") + '</div>';
  }
  function guardPage() {
    var g = guard(), o = focusOpt(), tu = meshTune();
    return tt("Pause", "every model, at any of these", tog('data-pgon="heat"', g.heat.on)) + tiles("heat")
      + tt("Go on", "when every one is back below", tog('data-pgon="safe"', g.safe.on)) + tiles("safe")
      + '<p class="tw-note">With Go on off, a hot answer stops instead of pausing.</p>'
      + tt("Before a model loads")
      + row("Quiet the phone", "Stops the apps a model does not need, so it gets their RAM.", tog('data-pgfocus="auto"', o.auto))
      + '<div class="tw-g2">' + row("Keep Play services", "", tog('data-pgfocus="gms"', o.gms)) + row("Stop Samsung extras", "", tog('data-pgfocus="extras"', o.extras)) + '</div>'
      + row("Free cached apps' RAM", "Core closes cached background apps before every load.", tog('id="xmfree"', tu.freeRam))
      + row("Read temperatures", "", '<select class="tw-sel" data-pglive="1">' + LIVE.map(function (o) { return '<option value="' + o[0] + '"' + (liveMode() === o[0] ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select>')
      + '<div class="tw-acts"><button type="button" class="tw-b pri" id="pgfocus"' + (pg.focusBusy || !hasCore() ? " disabled" : "") + '>' + (pg.focusBusy ? "Stopping apps…" : "Quiet now") + '</button>' + (hasCore() ? '' : '<span class="tw-note">needs Meridian Core</span>') + '</div>'
      + (pg.focusMsg ? '<p class="tw-note">' + esc(pg.focusMsg) + '</p>' : '');
  }

  /* ---------- 3.0.37 Framework: which port is kept, started or put to sleep, and which processes use them ----------
     docs/ports.json models (keep, idle, processes) gives the defaults; the owner's choice goes to Core in prm.engine. */
  var KEEP = [["always", "Always"], ["demand", "On demand"], ["manual", "By hand"]];
  function portName(p) { var x = window.MeridianPorts ? MeridianPorts.syncExtra().find(function (y) { return y.port === p; }) : null; return x ? x.t : String(p); }
  function jobPorts(t, j) { var x = t && t.jobs[j]; return x ? x.ports.join("/") : j; }
  function fwPage() {
    var t = fwTable(), h = tt("Ports", "Always · On demand (minutes, 0 = never) · By hand");
    fwPorts().forEach(function (p) {
      var f = fwOf(p), m = window.MeridianPortWin ? MeridianPortWin.modelOf(p) : null, st = window.MeridianPortWin ? MeridianPortWin.state(p) : { k: "" };
      var ctl = '<select class="tw-sel" data-fwkeep="' + p + '">' + KEEP.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === f.keep ? " selected" : "") + '>' + k[1] + '</option>'; }).join("") + '</select>'
        + '<input class="tw-in fw-idle" data-fwidle="' + p + '" inputmode="numeric" value="' + (f.keep === "demand" ? f.idle : "") + '" placeholder="' + (f.keep === "demand" ? "never" : "-") + '"' + (f.keep === "demand" ? "" : " disabled") + ' aria-label="Minutes before it sleeps">';
      var say = f.keep === "always" ? "never sleeps" : f.keep === "manual" ? "only you start it" : (p === 8089 ? "8086 wakes it" : "Core starts it") + (f.idle ? ", sleeps after " + f.idle + " min" : ", never sleeps");
      h += row(p + " · " + portName(p), (m ? m.name : p === 8089 ? "its reranker file" : "no model") + (st.k === "up" ? " · running" : "") + " · " + say, ctl, "fw" + p);
    });
    h += row("8085 · Embedding", "Always: Core keeps search by meaning up and starts it again.", '<span class="tw-dot up"></span>');
    h += tt("Processes", "chains of ports and tools");
    Object.keys((t && t.processes) || {}).forEach(function (n) {
      var pr = t.processes[n], chain = pr.steps.map(function (st) { return st.job ? st.name + " " + jobPorts(t, st.job) : st.name; }).join(" → ");
      h += row(n.charAt(0).toUpperCase() + n.slice(1) + (pr.exclusive ? " · alone" : ""), chain, "");
    });
    return h;
  }
  /* ---------- the Framework and the MoE master ---------- */
  function pipePage(r) {
    var sg = X.pipeSeg === "moe" ? "moe" : "fw";
    var h = '<div class="tw-tabs">' + [["fw", "Framework"], ["moe", "MoE master"]].map(function (x) { return '<button type="button" class="' + (x[0] === sg ? "on" : "") + '" data-pgpipe="' + x[0] + '">' + x[1] + '</button>'; }).join("") + '</div>';
    if (sg === "moe") return h + (window.MeridianMoE ? '<div class="tw-legacy">' + MeridianMoE.card() + '</div>' : '<p class="tw-note">The MoE engine is not loaded.</p>');
    return h + fwPage();
  }
  function autoPage() {
    var m = llamaModel(), i = m ? X.mesh.models.indexOf(m) : -1, sw = m && m.sweep;
    var h = window.MeridianAutoTune ? '<div class="tw-legacy">' + MeridianAutoTune.card(m) + '</div>' : '<p class="tw-note">Auto-tweak is not loaded.</p>';
    /* the thread sweep: llama-bench at every thread count on the model's own cores; the best counts for writing and reading */
    if (m) h += tt("Thread sweep", m.name) + row("Threads, one by one", sw ? (sw.err || "Fastest writing at " + sw.tg + " threads, reading at " + sw.pp + ".") : "llama-bench at every thread count on this model's cores.",
      '<button type="button" class="tw-b" data-xmsweep="' + i + '"' + (typeof sweepBusy !== "undefined" && sweepBusy ? " disabled" : "") + '>Sweep</button>');
    return h;
  }
  function body(s, r) {
    switch (s) {
      case "llama": return window.MeridianLlama ? MeridianLlama.page() : "";
      case "auto": return autoPage();
      case "pipe": return pipePage(r);
      case "guard": return guardPage();
      default: return portsHome();
    }
  }
  function page() {
    var r = readPhone(), s = sec();
    if (hasCore() && !pg.core && !pg.busy) readCore(function () { if (xsheet === "phone") paint(); });
    var head = '<div class="pg-h tw-hd"><button type="button" class="x-ib sm" id="xsclose" aria-label="Close">' + svg("back") + '</button><b class="tw-title">Tweaks</b><div class="pg-strip" id="pghtemps">' + tempsHtml(temps()) + '</div></div>';
    if (pickSend) return '<div class="x-sheet pg tw3">' + head + '<p class="tw-note">Choose the model that answers; your message goes out then.</p>' + modelCard() + '</div>';
    return '<div class="x-sheet pg tw3">' + head
      + '<div class="tw-nav" role="tablist" aria-label="Tweaks">' + SECS.map(function (x) { return '<button type="button" role="tab" data-pgsec="' + x[0] + '" class="' + (x[0] === s ? "on" : "") + '" aria-selected="' + (x[0] === s) + '">' + x[1] + '</button>'; }).join("") + '</div>'
      + '<div class="pg-body tw-page" data-pgsecnow="' + s + '">' + body(s, r) + '</div></div>';
  }
  function fitPage() {
    return '<div class="x-sheet pg tw3"><div class="pg-h tw-hd"><button type="button" class="x-ib sm" id="pgback" aria-label="Back">' + svg("back") + '</button><b class="tw-title">Fit check</b><span class="tw-note" style="margin-left:auto">will it run here?</span></div><div class="tw-page tw-legacy">' + fitBody() + '</div></div>';
  }

  /* ---------- live numbers while the page is open (the inputs are not repainted) ---------- */
  function tick() {
    if (xsheet !== "phone" || document.hidden) return;
    if (!pg.liveSince) pg.liveSince = Date.now();
    if (needLocal() && Date.now() - ((pg.local && pg.local.at) || 0) > 4000) readLocal();
    readCore(function () {
      var t = temps(), el;
      if ((el = document.getElementById("pghtemps"))) el.innerHTML = tempsHtml(t);
    });
  }

  function wire() {
    clearInterval(pg.timer); pg.timer = 0;
    liveTick();   /* Core reads the phone while this page is open, and as Tweaks > live readings says when it is closed */
    if (xsheet === "fit") { var bk = document.getElementById("pgback"); if (bk) bk.onclick = function () { xsheet = "phone"; paint(); }; return; }
    if (xsheet !== "phone") return;
    pg.timer = setInterval(tick, 2000);
    Array.prototype.forEach.call(document.querySelectorAll("[data-pglive]"), function (el) { el.onchange = function () { X.liveRead = el.value; saveX(); liveTick(); }; });
    var q = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
    q("[data-pgsec]").forEach(function (b) { b.onclick = function () { X.tweaksSec = b.getAttribute("data-pgsec"); pg.fp = ""; saveX(); paint(); var sh = document.querySelector(".x-sheet.pg"); if (sh) sh.scrollTop = 0; var on = document.querySelector('[data-pgsec].on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "center" }); }; });
    if (window.MeridianAutoTune && !pickSend && sec() === "auto") MeridianAutoTune.wire(paint, llamaModel());
    if (window.MeridianLlama && !pickSend && sec() === "llama") MeridianLlama.wire();
    if (window.MeridianMoE && !pickSend && sec() === "pipe") MeridianMoE.wire(paint);
    q("[data-pgpipe]").forEach(function (b) { b.onclick = function () { X.pipeSeg = b.getAttribute("data-pgpipe"); saveX(); paint(); }; });
    q("[data-pgfp]").forEach(function (b) { b.onclick = function () { pg.fp = b.getAttribute("data-pgfp"); paint(); }; });
    q("[data-pgfpx]").forEach(function (b) { b.onclick = function () { pg.fp = ""; paint(); }; });
    q("[data-pgon]").forEach(function (c) { c.onchange = function () { var side = c.getAttribute("data-pgon"); guard()[side].on = c.checked; saveX(); guardToCore(side); paint(); }; });
    var showG = function (side, key) { var v = guard()[side][key], el = document.getElementById("pgv-" + side + key); if (el) el.textContent = "≤ " + v + "°C"; };
    var bothG = function (key) { showG("heat", key); showG("safe", key); };
    q("[data-pgpm]").forEach(function (b) { b.onclick = function () { var a = b.getAttribute("data-pgpm").split("|"), g = guard(); if (!g[a[0]].on) return; guardSet(a[0], a[1], g[a[0]][a[1]] + Number(a[2])); bothG(a[1]); }; });
    q("[data-pgfocus]").forEach(function (c) { c.onchange = function () { focusOpt()[c.getAttribute("data-pgfocus")] = c.checked; saveX(); }; });
    var fb = document.getElementById("pgfocus");
    if (fb) fb.onclick = function () { fb.disabled = true; fb.textContent = "Stopping apps…"; focusRun().then(function (r) { toast(r.msg); paint(); }); };
    q("[data-embaction]").forEach(function (bt) { bt.onclick = function () {
      var action = bt.getAttribute("data-embaction"), st = document.getElementById("embsearchstatus");
      if (action === "refresh") { bt.disabled = true; var modelNote = "Embedding model file status unavailable";
        if (termuxFree()) termuxRun('F="$HOME/models/Qwen3-Embedding-0.6B-Q8_0.gguf"; [ -f "$F" ] && echo MODEL_FOUND || echo MODEL_MISSING; [ -x "$HOME/.meridian/bin/meridian-embedding" ] && echo TOOLS_INSTALLED || echo TOOLS_MISSING', 30).then(function (r) { modelNote = String(r.out || "").trim().replace(/\n/g, " · "); if (window.MeridianEmbeddingSearch) MeridianEmbeddingSearch.refresh().then(function (v) { if (st) st.textContent = (v.ready ? "Ready · " + v.count + " vectors · " + v.dim + " dimensions" : v.reason) + " · " + modelNote; bt.disabled = false; }); });
        else if (window.MeridianEmbeddingSearch) MeridianEmbeddingSearch.refresh().then(function (v) { if (st) st.textContent = (v.ready ? "Ready · " + v.count + " vectors · " + v.dim + " dimensions" : v.reason) + " · Termux busy"; bt.disabled = false; }); return; }
      if (!termuxFree()) { toast("Termux is busy. Wait for the current task to finish."); return; }
      var cmd = action === "start" ? "$HOME/.meridian/bin/meridian-embedding start" : action === "build" ? "$HOME/.meridian/bin/meridian-embedding build" : "$HOME/.meridian/bin/meridian-embedding stop";
      bt.disabled = true; if (st) st.textContent = action === "build" ? "Indexing… this can take several minutes" : action === "start" ? "Starting services…" : "Stopping…";
      var job = jobStart(wakeWrite() + cmd + " 2>&1"), result = job.r;
      if (!job.id) { bt.disabled = false; if (st) st.textContent = "Termux could not start the job: " + result; toast("Termux job could not start"); return; }
      var polls = 0, timer = setInterval(function () { polls++; var js = jobStatusOf(job.id);
        var out = String(js && js.out || ""), progress = out.match(/INDEXED\s+(\d+)\s*\/\s*(\d+)/);
        if (st && progress) st.textContent = "Indexing cards for search: " + progress[1] + " / " + progress[2];
        if ((!js || !js.done) && polls < 2400) return;
        clearInterval(timer); bt.disabled = false;
        if (!js || !js.done) { jobCancel(job.id); if (st) st.textContent = "Job timed out; partial index is resumable. Tap Build / resume again."; return; }
        if (st) st.textContent = out.slice(-500) || (js.done ? "Task finished." : "Task stopped.");
        if (window.MeridianEmbeddingSearch) MeridianEmbeddingSearch.refresh().then(function (v) { if (st) st.textContent = v.ready ? "Ready · " + v.count + " vectors · " + v.dim + " dimensions" : v.reason; paint(); });
        paint();
      }, 500);
    }; });
    q("[data-pgnum]").forEach(function (bt) { bt.onclick = function () { var a = bt.getAttribute("data-pgnum").split("|"), m = X.mesh.models[Number(a[0])]; if (m) setSlot(m, Number(a[1])); }; });
    q("[data-pgslot]").forEach(function (bt) { bt.onclick = function () { var m = slotModel(Number(bt.getAttribute("data-pgslot"))); if (!m) { toast("Tick " + bt.getAttribute("data-pgslot") + " on a model below"); return; } pg.llamaFor = m.id; pg.open.llama = true; paint(); var el = document.querySelector('[data-pgopen="llama"]'); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }; });
    q("[data-pgset]").forEach(function (bt) { bt.onclick = function () { var id = bt.getAttribute("data-pgset"); if (!slotOf(pipeModel(id) || {})) { toast("Settings open for models 1, 2 and 3. Tick a number first."); return; } pg.llamaFor = id; pg.open.llama = true; paint(); var el = document.querySelector('[data-pgopen="llama"]'); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }; });
    q("[data-pgadd]").forEach(function (bt) { bt.onclick = function () { var m = addFound("add:" + bt.getAttribute("data-pgadd")); if (m) toast(m.name + " added. Tap a port number on it to use it."); paint(); }; });
    q("[data-pgchat]").forEach(function (bt) { bt.onclick = function () { var on = bt.getAttribute("data-pgchat"); if (on === "online") { if (typeof ONLINE_OFF !== "undefined" && ONLINE_OFF) { toast(ONLINE_OFF); return; } setChoice("online"); if (pickSend && (draft || "").trim()) { pickSend = false; xsheet = null; paint(); doSend(); return; } toast("Chat answers online"); } else { setChoice("local"); var f = fixerModel(); X.mesh.lock = f ? f.id : ""; saveX(); toast("Chat answers with 1"); } paint(); }; });
    q("[data-pgrm]").forEach(function (bt) {
      bt.onclick = function () {
        var i = Number(bt.getAttribute("data-pgrm")), m = X.mesh.models[i]; if (!m) return;
        var go = function () {
          X.mesh.models.splice(i, 1);
          if (X.mesh.lock === m.id) X.mesh.lock = ""; if (X.mesh.loaded === m.id) X.mesh.loaded = "";
          var pp = pipeState(); ["fixer", "helper", "judge"].forEach(function (k) { if (pp[k] === m.id) pp[k] = ""; });
          if (typeof chats !== "undefined") chats.forEach(function (c) { if (c.meshOn) delete c.meshOn[m.id]; });
          if (typeof saveChats === "function") saveChats(chats);
          saveX(); pipeSync(); paint(); toast(m.name + " removed from the list. The file stays.");
        };
        if (window.mfConfirm) window.mfConfirm("Remove " + m.name + " from the list? The file stays on the phone.", { ok: "Remove", danger: true }).then(function (ok) { if (ok) go(); }); else go();
      };
    });
    /* 3.0.37 Framework: how each port is kept, and its minutes before it sleeps */
    q("[data-fwkeep]").forEach(function (el) { el.onchange = function () { fwSet(el.getAttribute("data-fwkeep"), "keep", el.value); paint(); }; });
    q("[data-fwidle]").forEach(function (el) { el.onchange = function () { var v = String(el.value || "").trim() || "0"; if (!/^\d{1,3}$/.test(v)) { toast("Minutes, 0 to 720"); return; } fwSet(el.getAttribute("data-fwidle"), "idle", v); paint(); }; });
    var ref = document.getElementById("pgref"); if (ref) ref.onclick = function () { pg.core = null; readCore(function () { paint(); }); };
    var r1 = document.getElementById("pgrestart1");
    if (r1) r1.onclick = function () { var m = focus(); if (!m || !termuxFree()) { toast("Termux is busy. Try again when it is free."); return; } r1.disabled = true; r1.textContent = "Restarting…"; X.mesh.loaded = ""; meshLoad(m).then(function (r) { if (!r.ok) toast(String(r.msg || "").split("\n")[0]); paint(); }); };
    var rm = document.getElementById("pgrmmiss");
    if (rm) rm.onclick = function () {
      var gone = meshModels().filter(function (m) { return m.missing; }), ids = gone.map(function (m) { return m.id; });
      X.mesh.models = X.mesh.models.filter(function (m) { return !m.missing; });
      if (ids.indexOf(X.mesh.lock) >= 0) X.mesh.lock = ""; if (ids.indexOf(X.mesh.loaded) >= 0) X.mesh.loaded = "";
      var pp = X.pipe; if (pp) ["fixer", "helper", "judge"].forEach(function (k) { if (ids.indexOf(pp[k]) >= 0) pp[k] = ""; });
      saveX(); paint(); toast("Removed " + gone.length + " from the list (no files were deleted)");
    };
    if (!pg.scanned && !(X.mesh.scan || {}).busy && typeof scanModels === "function") { pg.scanned = true; setTimeout(function () { if (xsheet === "phone" && !busy) scanModels(); }, 600); }
    var fit = document.getElementById("pgfit"); if (fit) fit.onclick = function () { xsheet = "fit"; paint(); };
  }

  /* ---------- Heat Guard at work: while a local model answers ---------- */
  var run = { t: 0, paused: false, since: 0 };
  function signal(sig) { return termuxRun("pkill -" + sig + " -x llama-server && echo OK", 40).then(function (r) { return /OK/.test(String((r && r.out) || "")); }); }
  function guardStart(onStop, onStatus) {
    guardStop(); var g = guard(); if (!g.heat.on) return;
    var step = function () {
      readCore(function () {
        var t = temps(), names = { batt: "battery", cpu: "CPU", gpu: "GPU", ap: t.apName };
        if (!run.paused) {
          var over = KEYS.map(function (k) { return k[0]; }).find(function (k) { return t[k] != null && t[k] >= g.heat[k]; });
          if (over) {
            var info = { what: names[over], t: t[over], lim: g.heat[over] };
            if (!g.safe.on) { onStop(info); return; }
            signal("STOP").then(function (ok) {
              if (!ok) { onStop(info); return; }
              run.paused = true; run.since = Date.now();
              onStatus("Paused by Heat Guard: " + info.what + " " + Math.round(info.t) + " °C. Resumes at Safeguard.");
              run.t = setTimeout(step, 5000);
            });
            return;
          }
        } else {
          var cool = KEYS.every(function (k) { return t[k[0]] == null || t[k[0]] <= g.safe[k[0]]; });
          if (cool) { signal("CONT"); run.paused = false; onStatus("Cooled down. Answering again…"); }
          else if (Date.now() - run.since > 15 * 60000) { signal("CONT"); run.paused = false; onStop({ what: "the phone", t: Math.max(t.cpu || 0, t.batt || 0), lim: g.safe.cpu }); return; }
        }
        run.t = setTimeout(step, 5000);
      });
    };
    run.t = setTimeout(step, 5000);
  }
  function guardStop() { clearTimeout(run.t); run.t = 0; if (run.paused) { run.paused = false; signal("CONT"); } }

  /* "Ask about this phone": the readings and what was measured here, never a model's guess */
  function report() {
    var r = readPhone(), t = temps(), name = deviceName(), L = [];
    L.push("**This phone**" + (name ? ": " + name + " · " + socName() : "") + (pg.core && pg.core.props["ro.build.version.release"] ? " · Android " + pg.core.props["ro.build.version.release"] : ""));
    if (r.memTotal) L.push("- RAM: " + gb(r.memTotal) + ", " + gb(r.memAvail) + " free now" + (r.swapTotal ? " · swap " + gb(r.swapTotal - r.swapFree) + " of " + gb(r.swapTotal) + " used" : ""));
    var cl = r.clusters || [];
    if (cl.length) L.push("- CPU: " + (r.cores || []).length + " cores in " + cl.length + " clusters: " + cl.map(function (c) { return MClock.label(c) + " up to " + c.hw + " MHz"; }).join(", "));
    L.push("- GPU: " + (r.gpu ? MClock.text(r.gpu) : "clock not readable here"));
    var tt = [["Battery", t.batt], ["CPU", t.cpu], ["GPU", t.gpu], [t.apName, t.ap]].filter(function (x) { return x[1] != null; });
    if (tt.length) L.push("- Temperatures: " + tt.map(function (x) { return x[0] + " " + Math.round(x[1]) + " °C"; }).join(", "));
    var ms = meshModels().slice().sort(bySize), runs = [];
    ms.forEach(function (m) { (m.benchRuns || []).forEach(function (b) { if (b.tg) runs.push({ m: m, b: b }); }); });
    L.push(""); L.push("**Measured on this phone** (Speed test, best run per model)");
    var best = {};
    runs.forEach(function (x) { if (!best[x.m.id] || x.b.tg > best[x.m.id].b.tg) best[x.m.id] = x; });
    var rows = Object.keys(best).map(function (k) { return best[k]; }).sort(function (a, b) { return paramsOf(b.m) - paramsOf(a.m); });
    if (!rows.length) L.push("- No speed test yet. Run Speed test on your models in Tweaks › Models: the answer then comes from measured numbers.");
    rows.forEach(function (x) {
      var b = x.b, cfg = [b.mode || b.backend, b.threads ? b.threads + " threads" : "", b.cores ? "cores " + b.cores : "", b.ngl !== "" && b.ngl != null ? "ngl " + b.ngl : "", b.fa ? "flash attention" : ""].filter(Boolean).join(", ");
      L.push("- " + x.m.name + " (" + paramsOf(x.m) + "B" + (x.m.bytes ? ", " + (x.m.bytes / 1073741824).toFixed(1) + " GB" : "") + "): **" + Math.round(b.tg * 10) / 10 + " tok/s** writing, " + Math.round(b.pp) + " tok/s reading" + (cfg ? " · " + cfg : ""));
    });
    var fits = (typeof fitStore === "function" ? fitStore() : []).filter(function (f) { return f.ok; });
    if (fits.length) L.push("- Fit check passed: " + fits.slice(0, 6).map(function (f) { return String(f.file || "").replace(/^.*\//, "").replace(/\.gguf$/i, "") + " at " + f.ctx + " context"; }).join("; "));
    L.push("");
    var good = rows.filter(function (x) { return x.b.tg >= 8; })[0];
    if (good) L.push("**Best fit:** " + good.m.name + ", the largest model that writes at 8 tok/s or more here (" + Math.round(good.b.tg * 10) / 10 + " tok/s with the settings above).");
    else if (rows.length) L.push("**Best fit:** " + rows[rows.length - 1].m.name + " is the fastest measured (" + Math.round(rows[rows.length - 1].b.tg * 10) / 10 + " tok/s); none reached 8 tok/s yet.");
    else if (r.memAvail) {
      var room = r.memAvail / 1048576 - 1.5, est = ms.filter(function (m) { return m.bytes && m.bytes / 1073741824 <= room; }).pop();
      L.push("**Estimate, not measured:** " + (est ? est.name + " is the largest of your models that fits in the free RAM now (" + (est.bytes / 1073741824).toFixed(1) + " GB of " + room.toFixed(1) + " GB)." : "none of your models fits in the free RAM now; release RAM in Tweaks first."));
    }
    return L.join("\n");
  }
  /* Heat Guard sends STOP and CONT to every llama-server by name (pkill -x), so the helper and judge pause and resume
     with the model on 8080 */
  window.PhonePage = { setSlot: setSlot, slotOf: slotOf, llamaFor: function (id) { pg.llamaFor = id; pg.open.llama = true; }, page: page, fitPage: fitPage, wire: wire, guardStart: guardStart, guardStop: guardStop, guardPaused: function () { return !!run.paused; }, temps: temps, report: report, open: open,
    section: function (s) { if (s && (SECS.some(function (x) { return x[0] === s; }) || OLD[s])) X.tweaksSec = s; return sec(); }, sections: function () { return SECS.map(function (x) { return x[0]; }); } };
})();
