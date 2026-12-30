/* Meridian Chat 3.0.35: Tweaks › llama.cpp, one page for everything llama.cpp is: how a port's model runs (Run), the
   llama.cpp it runs with (Build), what the backends read at start (Drivers) and saved setups (Presets).
   One port at a time, picked at the top (the seats, the CPU and GPU builds, the ports the owner added, the embedding model, the reranker).
   Every page fits one screen: each option with one sentence where there is room and only its name where there is not.
   3.0.37 Run has two tabs, Basics and Advanced, each one screen; the llama-server options are merged by what they do
   (about 18 in all, chat.js ADV_KEYS), so there is no fast pick on Run. Build and Presets keep theirs (Windows 10 logic). */
/* (the 3.0.35 notes go on:)
   Every change is saved the moment it is made and the row shows it (✓ saved); what needs a restart says so.
   The saving itself is the one each setting always had: a model's settings through chat.js (data-xmt, mSet), the build
   switches in X.build (TweaksPro), the backend switches in X.build.env (written to ~/.meridian/env by TweaksPro.envScript),
   a port's build and driver through the port windows (data-pwpre, data-pwbld). */
(function (W) {
  "use strict";
  var D = document, L = { fp: "", g: "", flash: { k: "", at: 0 }, envT: 0, envMsg: "", presMsg: "", parts: { run: true, build: true, drivers: true, guard: false, focus: false } };
  function e(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function TP() { return W.TweaksPro; }
  function MP() { return W.MeridianPorts; }
  function PW() { return MeridianPage.need("chat.portwin"); }
  function ports() { return MP() ? MP().syncExtra() : [{ port: MAIN_PORT, t: "Seat 1 · Master" }]; }
  function port() { var p = Number(X.llamaPort); return ports().some(function (x) { return x.port === p; }) ? p : (MeridianPage.need("chat.workport") || function () { return MAIN_PORT; })(); }
  function isSearch(p) { var x = ports().find(function (y) { return y.port === p; }); return !!(x && (x.role === "embed" || x.role === "embedding")); }
  function modelOf(p) { return PW() ? PW().modelOf(p) : null; }
  function seg() { var s = X.llamaSeg; return ["run", "build", "drivers", "presets", "phones"].indexOf(s) >= 0 ? s : "run"; }
  function flashed(k) { return L.flash.k === k && Date.now() - L.flash.at < 1800; }
  function flash(k) { L.flash = { k: k, at: Date.now() }; var el = D.querySelector('.tw-opt[data-twk="' + k + '"]'); if (el) { el.classList.remove("saved"); void el.offsetWidth; el.classList.add("saved"); } }

  /* ---------------------------------------------------------------- the pieces every page is made of */
  /* a row: the glowing line at its start, the name, one sentence (or none), the control */
  /* the flag or variable behind a setting: only on "?", never in its name */
  var FLAG = { backend: "-ngl / -ot", ctx: "-c", ngl: "-ngl", cores: "taskset -c", threads: "-t", ctk: "-ctk -ctv", fa: "-fa", b: "-b", ub: "-ub", n: "-n", think: "-rea off · --reasoning-budget 0", extra: "added as typed",
    load: "-lm (mmap, mlock, none)", moe: "--cpu-moe · --n-cpu-moe", cram: "--cache-ram", slots: "--slot-save-path", tb: "-tb", sme: "GGML_KLEIDIAI_SME", sched: "--prio · --poll · --cpu-strict",
    samp: "--temp --top-k --top-p --min-p", ropes: "--rope-scaling yarn --rope-scale", spec: "--spec-type · --spec-draft-n-max" };
  function qBtn(k, name, i) {
    var key = String(k).replace(/^(b|env)\./, ""), H = typeof HELP !== "undefined" ? HELP : {};
    if (i != null && H[key]) return ' <button type="button" class="tw-q" data-xhelp="' + key + '|' + i + '" aria-label="What ' + e(name) + ' does">?</button>';
    var f = /^env\./.test(k) ? key : /^b\./.test(k) ? (function () { var it = bItem(key); return it && it.f ? "-D" + it.f : ""; })() : FLAG[key];
    return f ? ' <button type="button" class="tw-q" data-twflag="' + e(f) + '" aria-label="' + e(name) + ': ' + e(f) + '">?</button>' : '';
  }
  function opt(k, name, sentence, ctrl, help) {
    var hi = help && String(help).indexOf("|") > 0 ? String(help).split("|")[1] : null;
    return '<div class="tw-opt' + (flashed(k) ? " saved" : "") + (sentence ? "" : " tight") + '" data-twk="' + e(k) + '"><div class="tw-l"><b>' + e(name) + (help !== false ? qBtn(k, name, hi) : '') + '<em class="tw-ok">✓ saved</em></b>'
      + (sentence ? '<span>' + e(sentence) + '</span>' : '') + '</div>' + ctrl + '</div>';
  }
  function title(t, aside) { return '<div class="tw-t"><b>' + e(t) + '</b>' + (aside ? '<span>' + e(aside) + '</span>' : '') + '</div>'; }
  function sel(attr, v, opts) { return '<select class="tw-sel" ' + attr + '>' + opts.map(function (o) { return '<option value="' + e(o[0]) + '"' + (String(v) === String(o[0]) ? " selected" : "") + '>' + e(o[1]) + '</option>'; }).join("") + '</select>'; }
  function inp(attr, v, ph, wide, mode) { return '<input class="tw-in' + (wide ? " wide" : "") + '" ' + attr + ' value="' + e(v == null ? "" : v) + '" placeholder="' + e(ph == null ? "" : ph) + '" inputmode="' + (mode || "text") + '" autocapitalize="off" autocomplete="off" spellcheck="false">'; }
  function tg(attr, on) { return '<label class="tw-tg"><input type="checkbox" ' + attr + (on ? " checked" : "") + '><i></i></label>'; }
  function fpBtn(id, name, count) { return '<button type="button" class="tw-fpb" data-tlfp="' + id + '"><span>' + e(name) + '</span><i>' + e(count) + '</i></button>'; }

  /* ---------------------------------------------------------------- Run: how this port's model runs */
  var ESS = [
    ["backend", "Where it runs", "GPU, CPU, or both with the layers split by kind.", "sel", [["gpu", "GPU"], ["cpu", "CPU"], ["hybrid", "CPU + GPU"], ["gpu-ffn", "GPU, feed-forward on CPU"], ["gpu-attn", "GPU, attention on CPU"], ["auto", "Auto"]]],
    ["ctx", "Context", "How much of the chat it keeps in view; each doubling doubles that memory.", "num"],
    ["ngl", "GPU layers", "Layers the GPU computes; the rest run on the cores below.", "num"],
    ["cores", "Cores", "The CPU cores it may use, like 6-9; empty means all of them.", "text"],
    ["threads", "Threads", "Workers on those cores; more workers than cores only adds waiting.", "num"]
  ];
  var BASIC = [["ctk", "Chat memory", "sel", [["f16", "f16"], ["q8_0", "q8_0 · half"], ["q4_0", "q4_0 · quarter"]]], ["fa", "Flash attention", "sel", [["auto", "Auto"], ["on", "On"], ["off", "Off"]]]];
  /* 3.0.37 Advanced: every other llama-server option, merged by what it does (chat.js ADV_KEYS); one screen, names only */
  var SAMP = { precise: { temp: "0.3", topk: "20", topp: "0.8", minp: "0.05" }, creative: { temp: "1.0", topk: "64", topp: "0.95", minp: "0.02" } };
  var SKEYS = ["temp", "topk", "topp", "minp"];
  function sampOf(a) {
    if (SKEYS.every(function (k) { return !a[k]; })) return "";
    var hit = Object.keys(SAMP).find(function (n) { return SKEYS.every(function (k) { return String(a[k]) === SAMP[n][k]; }); });
    return hit || "custom";
  }
  function loadOf(a) { var l = a.mlock === "on", r = a.mmap === "off"; return l && r ? "both" : l ? "lock" : r ? "read" : ""; }
  function schedOf(a) {
    var p = a.prio || "", q = a.poll || "", c = a.cpustrict || "";
    return !p && !q && !c ? "" : p === "0" && q === "0" && !c ? "quiet" : p === "2" && q === "100" && c === "on" ? "fast" : "own";
  }
  function moeOpts(m) {
    var L = Number(m.meta && m.meta.layers) || 0, o = [["", "Auto"], ["off", "Off"]];
    if (L) [Math.round(L / 4), Math.round(L / 2), Math.round(L * 3 / 4)].filter(function (v, i, x) { return v > 0 && x.indexOf(v) === i; }).forEach(function (v) { o.push(["n:" + v, v + " of " + L + " on CPU"]); });
    return o;
  }
  function ctrlFor(i, k, type, v, ph, opts, wide) {
    var a = 'data-xmt="' + i + '|' + k + '"';
    if (type === "sel") return sel(a, v == null ? "" : v, opts);
    return inp(a, v, ph, wide, type === "num" ? "decimal" : "text");
  }
  function runPage(p) {
    if (isSearch(p)) return searchPage();
    if (PW() && PW().isSem(p)) {
      var up = PW().state(p).k === "up";
      return title("Reranker", "puts the found cards in order") + PW().semRows(p)
        + '<div class="tw-foot"><div class="tw-acts"><button type="button" class="tw-b pri" data-pwload="' + p + '">' + (up ? "Reload" : "Load") + '</button><button type="button" class="tw-b" data-pwstop="' + p + '">Stop</button>'
        + '<button type="button" class="tw-b" data-pwpage="' + p + '|test">Score a known pair</button></div></div>';
    }
    var m = modelOf(p);
    if (!m) return '<div class="tw-empty"><b>No model on port ' + p + '</b><span>Put one on it in Ports: tap its number on a model.</span></div>';
    var i = X.mesh.models.indexOf(m), tu = meshTuneFor(m), raw = m.tune || {}, a = tu.adv || {}, adv = X.llamaRun === "adv";
    var h = '<div class="tw-seg two tw-runseg"><button type="button" class="' + (adv ? "" : "on") + '" data-tlrun="basic">Basics</button><button type="button" class="' + (adv ? "on" : "") + '" data-tlrun="adv">Advanced</button></div>';
    if (!adv) {
      h += title("Essentials", m.name);
      /* what llama-server really runs with: the context it gave, the prompt of the last answer */
      if (m.nctx || m.lastPrompt || X.mesh.loaded === m.id) h += '<div class="tw-stat"><span id="xctxline">Context: ' + (m.nctx ? m.nctx + " tokens (read from llama-server; setting " + tu.ctx + ")" : "not read yet (setting " + tu.ctx + ")") + '</span> · <span id="xpromptline">Last answer: '
        + (m.lastPrompt ? m.lastPrompt.tokens + " prompt tokens" + (m.lastPrompt.exact ? " (from llama-server)" : " (from the reply's token count)") : "no token count yet") + '</span></div>';
      ESS.forEach(function (o) {
        var ph = o[0] === "cores" ? "all" : String(tu[o[0]] == null ? "" : tu[o[0]]);
        h += opt(o[0], o[1], o[2], o[3] === "sel" ? ctrlFor(i, o[0], "sel", tu[o[0]], "", o[4]) : ctrlFor(i, o[0], o[3], raw[o[0]], ph), o[0] + "|" + i);
      });
      if (Object.keys(raw).length) h += '<div class="tw-acts"><button type="button" class="tw-b" data-tlown="' + i + '">Back to Meridian\'s own settings</button></div>';
      h += title("Answers") + '<div class="tw-g2">' + BASIC.map(function (o) { return opt(o[0], o[1], "", ctrlFor(i, o[0], "sel", tu[o[0]], "", o[3]), o[0] + "|" + i); }).join("")
        + opt("think", "Thinking", "", tg('data-xmthink="' + i + '"', !!tu.think)) + opt("n", "Reply limit", "", ctrlFor(i, "n", "num", raw.n, "none")) + '</div>';
    } else {
      h += '<div class="tw-adv">';
      var sc = schedOf(a), sp = sampOf(a), mo = a.ncmoe ? "n:" + a.ncmoe : a.moe === "off" ? "off" : "", MO = moeOpts(m);
      if (mo && !MO.some(function (x) { return x[0] === mo; })) MO.push([mo, a.ncmoe + " layers on the CPU"]);
      h += title("Memory", m.name) + '<div class="tw-g2">'
        + opt("load", "Keep in RAM", "", sel('data-tlload="' + i + '"', loadOf(a), [["", "Auto · map the file"], ["lock", "Lock in RAM"], ["read", "Read it fully"], ["both", "Read fully and lock"]]))
        + opt("moe", "MoE experts", "", sel('data-tlmoe="' + i + '"', mo, MO))
        + opt("cram", "Prompt cache, MiB", "", ctrlFor(i, "cram", "num", a.cram, m.meta && Number(m.meta.experts) > 1 ? "256" : "2048"))
        + opt("slots", "Chats on disk, MB", "", inp('data-tlslots="' + i + '"', a.slots === "off" ? "0" : a.slotcap, "2048 · 0 off", false, "numeric")) + '</div>';
      h += title("Speed") + '<div class="tw-g2">'
        + opt("b", "Prompt step", "", ctrlFor(i, "b", "num", raw.b, "default")) + opt("ub", "Micro step", "", ctrlFor(i, "ub", "num", raw.ub, "default"))
        + opt("tb", "Prompt threads", "", ctrlFor(i, "tb", "num", a.tb, "as threads"))
        + opt("sme", "SME2 threads", "", ctrlFor(i, "sme", "sel", tu.sme === "auto" ? "" : tu.sme, "", [["", "Auto"], ["off", "Off"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]]))
        + opt("sched", "Scheduling", "", sel('data-tlsched="' + i + '"', sc, [["", "Normal"], ["quiet", "Quiet · no busy wait"], ["fast", "Fast · high priority"]].concat(sc === "own" ? [["own", "Auto-tweak's · prio " + (a.prio || "-") + ", poll " + (a.poll || "-")]] : [])))
        + opt("ropes", "Longer context", "", ctrlFor(i, "ropes", "sel", a.ropes || "", "", [["", "Off"], ["2", "2× (YaRN)"], ["4", "4× (YaRN)"]])) + '</div>';
      h += title("Sampling") + opt("samp", "Profile", "", sel('data-tlsamp="' + i + '"', sp, [["", "Model card"], ["precise", "Precise"], ["creative", "Creative"]].concat(sp === "custom" ? [["custom", "Your own"]] : [])))
        + '<div class="tw-g4">' + [["temp", "Temp"], ["topk", "Top-k"], ["topp", "Top-p"], ["minp", "Min-p"]].map(function (x) { return opt(x[0], x[1], "", ctrlFor(i, x[0], "num", a[x[0]], "card"), false); }).join("") + '</div>';
      h += title("Drafting") + '<div class="tw-g2">' + opt("spec", "Method", "", ctrlFor(i, "spec", "sel", a.spec || "", "", [["", "Auto · MTP, n-gram"], ["mtp", "MTP only"], ["ngram", "N-gram only"], ["draft", "Draft model"], ["off", "Off"]]))
        + opt("dmax", "Words ahead", "", ctrlFor(i, "dmax", "num", a.dmax, "3")) + '</div>'
        + opt("extra", "Extra flags", "", ctrlFor(i, "extra", "text", raw.extra, "any llama-server flag", null, true), "extra|" + i);
      if (m.specTest) h += '<p class="tw-note">' + e(m.specTest.err || (typeof MeridianPage.need("bench.specVerdict") === "function" ? MeridianPage.need("bench.specVerdict")(m.specTest) : "")) + '</p>';
      if (m.mtp === 0 && /qwen[_-]?3\.?5/i.test(String(m.file || ""))) h += '<p class="tw-note">This file has no MTP head; a build made with llama.cpp b9180 or newer has one.</p>';
      h += '</div>';
    }
    h += '<div class="tw-foot">' + (adv ? '<div class="tw-acts"><button type="button" class="tw-b" data-xmspec="' + i + '">Test drafting on and off</button></div>' : '')
      + '<p class="tw-note">Saved at once. A running model takes them when it reloads' + (m.dirty || (typeof fixerStale === "function" && fixerStale(m)) ? ': this one runs with older settings.' : '.') + '</p></div>';
    return h;
  }
  /* the fast pick: a panel over the page with its groups on top, one group on screen */
  function panel(t, sub, groups, on, body) {
    return '<div class="tw-fp" role="dialog" aria-label="' + e(t) + '"><div class="tw-fph"><div><b>' + e(t) + '</b><span>' + e(sub) + '</span></div><button type="button" class="tw-x" data-tlfpx="1" aria-label="Close">×</button></div>'
      + (groups.length ? '<div class="tw-fpg">' + groups.map(function (g) { return '<button type="button" data-tlfpg="' + g[0] + '" class="' + (g[0] === on ? "on" : "") + '">' + e(g[1]) + '</button>'; }).join("") + '</div>' : '')
      + '<div class="tw-fpb2">' + body + '</div></div>';
  }
  function searchPage() {
    var SM = MeridianPage.need("search.model"), ES = MeridianPage.need("search.embedding"), st = ES ? ES.state() : null;
    return (SM ? '<div class="tw-legacy">' + SM.card() + '</div>' : '')
      + (st ? '<div class="tw-stat' + (st.ready ? "" : " off") + '">Search index: ' + e(st.ready ? st.count + " cards, " + st.dim + " dimensions" : st.reason || "not ready") + '</div>'
        + '<div class="tw-acts"><button type="button" class="tw-b" data-embaction="start">Start</button><button type="button" class="tw-b" data-embaction="build">Build index</button><button type="button" class="tw-b" data-embaction="stop">Stop</button></div>' : '');
  }

  /* ---------------------------------------------------------------- Build: the llama.cpp this port runs */
  var MINE = [["shared", "One program", "Nothing from Termux or another build can slip into this port.", true], ["native", "Every instruction of this CPU", "SME too; Termux's clang 21 crashes on it, so it stays off.", false],
    ["arch", "ARM level", "What the build may assume of the CPU while the one above is off.", false], ["vulkan", "Vulkan", "The GPU backend; GPU layers need it.", false], ["kleidi", "KleidiAI", "Arm's matrix kernels for Q4_0 and Q8_0.", false], ["ref", "Source", "The llama.cpp branch, tag or commit.", false]];
  function bItem(k) { var T = TP(); var f = null; T.cats.forEach(function (c) { c.items.forEach(function (it) { if (it.k === k) f = it; }); }); return f; }
  function bCtrl(it, b, inv) {
    var v = b[it.k];
    if (it.type === "bool") return tg('data-twb="' + it.k + '"' + (inv ? ' data-inv="1"' : ""), inv ? !v : !!v);
    if (it.type === "sel") return sel('data-twv="' + it.k + '"', v, it.o.map(function (o) { return [o[0], o[1].replace(/ \(.*\)$/, "")]; }));
    if (it.type === "multi") return '<div class="tw-chips">' + it.o.map(function (o) { var on = v.indexOf(o) >= 0; return '<button type="button" class="' + (on ? "on" : "") + '" data-twm="' + it.k + '|' + o + '">' + e(o.replace(/^llama-/, "")) + '</button>'; }).join("") + '</div>';
    return inp('data-twv="' + it.k + '"', v, it.def || "", false);
  }
  function buildPage(p) {
    var M = MP(), T = TP(); if (!M || !T) return "";
    var v = M.profile(p), s = (M.st() || {})[p] || {}, b = T.cfg(), pr = T.problems(b);
    var h = title("Port " + p + "'s llama.cpp", M.label(v))
      + '<div class="tw-seg">' + M.PROFILES.map(function (x) { return '<button type="button" class="' + (x[0] === v ? "on" : "") + '" data-pwpre="' + p + '|' + x[0] + '">' + e({ gpu: "GPU", cpu: "CPU", moe: "MoE", mine: "Mine", package: "Package" }[x[0]]) + '</button>'; }).join("") + '</div>'
      + '<div class="tw-stat' + (s.bstate === "failed" ? " bad" : s.bstate === "building" ? " busy" : "") + '">' + e(M.bline(p, s)) + '</div>'
      + '<div class="tw-acts">' + (v !== "package" ? '<button type="button" class="tw-b pri" data-pwbld="' + p + '|now"' + (s.bstate === "building" || (v === "mine" && pr.length) ? " disabled" : "") + '>Build now</button><button type="button" class="tw-b" data-pwbld="' + p + '|re"' + (s.bstate === "building" || (v === "mine" && pr.length) ? " disabled" : "") + '>Rebuild</button>' : '')
      + '<button type="button" class="tw-b" data-pwpage="' + p + '|build">Live log</button></div>';
    h += title("Mine", "used by ports set to Mine");
    MINE.forEach(function (x) { var it = bItem(x[0]); if (it) h += opt("b." + x[0], x[1], x[2], bCtrl(it, b, x[3])); });
    pr.forEach(function (x) { h += '<p class="tw-note bad">' + e(x) + '</p>'; });
    var n = 0; T.cats.forEach(function (c) { n += c.items.length; });
    h += '<div class="tw-foot">' + fpBtn("cmake", "Every build switch", n + " · " + T.cats.length + " groups") + (W.MeridianEnginesKnown ? fpBtn("engines", "Every engine", W.MeridianEnginesKnown.list().length + " known") : "") + '</div>';
    return h;
  }
  function cmakePanel() {
    var T = TP(), b = T.cfg(), c = T.cats.find(function (x) { return x.id === L.g; }) || T.cats[0];
    var body = '<div class="tw-g2">' + c.items.map(function (it) { return opt("b." + it.k, it.t.replace(/ \(.*\)$/, ""), "", bCtrl(it, b, it.k === "shared")); }).join("") + '</div>';
    if (c.id === "src") body += '<p class="tw-note">The commands it runs:</p><pre class="tw-pre">' + e(T.script(b)) + '</pre>';
    return panel("Every build switch", "Mine · saved for the next build", T.cats.map(function (x) { return [x.id, x.t.replace(/ and .*| \(.*\)/, "")]; }), c.id, body);
  }

  function enginesPanel() {
    var K = W.MeridianEnginesKnown, g = K.GROUPS.some(function (x) { return x[0] === L.g; }) ? L.g : "here";
    return panel("Every engine", "What runs models on a phone", K.GROUPS, K.state.q ? "" : g, K.body(g));
  }

  /* ---------------------------------------------------------------- Drivers: what the backends read at start */
  var ENV = { GGML_VK_PREFER_HOST_MEMORY: ["Shared CPU-GPU memory", "Buffers in memory both can see; often faster on phones."], GGML_VK_DISABLE_F16: ["No half-precision shaders", "Only for a driver that computes them wrong."],
    GGML_VK_DISABLE_COOPMAT: ["No GPU matrix extension", "For a driver whose matrix cores are slow or wrong."], GGML_VK_DISABLE_INTEGER_DOT_PRODUCT: ["No integer dot product", "For a driver that mis-handles it."],
    GGML_VK_DISABLE_GDN_CHUNKED: ["Qwen3.5 linear layers, old path", "The new path needs GPU matrix cores; the old one runs everywhere."], OCL_VENDOR: ["OpenCL from the phone", "Adreno's own OpenCL driver from /vendor."],
    GGML_MOE_PREFETCH: ["Reading experts ahead, 0 to 2", "For a mixture of experts larger than the memory, on llama.cpp. Empty is 2."],
    GGML_VK_VISIBLE_DEVICES: ["Vulkan devices", "Which GPUs llama.cpp sees, like 0."], GGML_KLEIDIAI_SME: ["SME2 threads, all ports", "Empty lets llama.cpp decide; 0 is off."] };
  function driversPage(p) {
    var M = MP(), T = TP(); if (!T) return "";
    var s = (M && M.st() || {})[p] || {}, b = T.cfg();
    var h = title("GPU driver of port " + p, s.driver === "radv" ? "RADV" : "Android's")
      + '<div class="tw-seg two"><button type="button" class="' + (s.driver === "radv" ? "" : "on") + '" data-pwbld="' + p + '|system">Android\'s</button><button type="button" class="' + (s.driver === "radv" ? "on" : "") + '" data-pwbld="' + p + '|radv">RADV</button></div>'
      + '<p class="tw-note">RADV runs on this port only, from Download/radv-xclipse.zip; the other ports keep theirs.</p>'
      + opt("drv", "Driver for all ports", "Turnip and the wrapper are for Adreno GPUs.", sel('data-twdrv="1"', b.driver === "radv" ? "system" : b.driver, T.drivers.filter(function (d) { return d[0] !== "radv"; }).map(function (d) { return [d[0], { system: "Android's", turnip: "Turnip", wrapper: "Mesa wrapper" }[d[0]] || d[1]]; })));
    h += title("Read at every start", b.envDirty ? "not applied" : "all ports");
    if (L.envMsg) h += '<p class="tw-note bad">' + e(L.envMsg) + '</p>';
    T.runEnv.forEach(function (x) {
      var w = ENV[x.k] || [x.t, x.d], v = b.env[x.k] || "", bin = String(x.rx) === String(/^[01]$/);
      h += opt("env." + x.k, w[0], w[1], bin ? tg('data-twenv="' + x.k + '"', v === "1") : inp('data-twenv="' + x.k + '"', v, "auto", false, "numeric"), "env." + x.k);
    });
    return h;
  }

  /* ---------------------------------------------------------------- Presets: saved setups */
  function presetsPage(p) {
    var T = TP(); if (!T) return "";
    var m = modelOf(p), list = T.builtin.concat(T.saved());
    var h = title("Save what port " + p + " has now", m ? m.name : "no model: the model part is left out")
      + '<div class="tw-chips">' + [["run", "Model"], ["build", "Build"], ["drivers", "Drivers"], ["guard", "Heat"], ["focus", "Quiet"]].map(function (x) { return '<button type="button" class="' + (L.parts[x[0]] ? "on" : "") + '" data-twpart="' + x[0] + '">' + x[1] + '</button>'; }).join("") + '</div>'
      + '<div class="tw-save">' + inp('id="twpname" maxlength="40"', "", "Name, like MoE cool", true) + '<button type="button" class="tw-b pri" data-twsave="1">Save</button></div>';
    h += title("Presets", T.saved().length + " yours · " + T.builtin.length + " Meridian's");
    h += '<div class="tw-list">' + list.map(function (pr, i) {
      var parts = ["run", "build", "env", "guard", "focus"].filter(function (k) { return pr[k] || (k === "env" && pr.driver); }).map(function (k) { return { run: "model", build: "build", env: "drivers", guard: "heat", focus: "quiet" }[k]; });
      var line = pr.line || (pr.builtin ? "" : "Yours, " + new Date(pr.at).toLocaleDateString() + ": " + parts.join(", ") + ".");
      return '<div class="tw-pr"><div><b>' + e(pr.name) + '</b><span>' + e(line) + '</span></div>'
        + '<button type="button" class="tw-b" data-twload="' + i + '">Load</button>' + (pr.builtin ? '' : '<button type="button" class="tw-x" data-twdel="' + (i - T.builtin.length) + '" aria-label="Delete ' + e(pr.name) + '">×</button>') + '</div>';
    }).join("") + '</div>';
    h += '<div class="tw-foot">' + fpBtn("share", "Export and import", "as text") + (L.presMsg ? '<p class="tw-note">' + e(L.presMsg) + '</p>' : '') + '</div>';
    return h;
  }
  function sharePanel() {
    var T = TP(), last = T.saved().length ? JSON.stringify(T.saved()[T.saved().length - 1], null, 1) : "";
    return panel("Export and import", "a preset as text", [], "", '<textarea class="tw-ta" id="twjson" rows="9" spellcheck="false" placeholder="Paste a preset here">' + e(last) + '</textarea>'
      + '<div class="tw-acts"><button type="button" class="tw-b" data-twcopy="1">Copy the newest</button><button type="button" class="tw-b pri" data-twimport="1">Import</button></div>');
  }

  /* ---------------------------------------------------------------- the page */
  function page() {
    var p = port(), m = isSearch(p) ? null : modelOf(p), sg = seg(), st = PW() ? PW().state(p) : { t: "" };
    var head = '<div class="tw-ph"><div class="tw-who"><b>' + e(isSearch(p) ? "Qwen3-Embedding" : m ? m.name : PW() && PW().isSem(p) ? "No file yet" : "No model") + '</b><span>port ' + p + ' · ' + e(st.t) + '</span></div>'
      + '<div class="tw-pick" role="radiogroup" aria-label="Port">' + ports().map(function (x) { return '<button type="button" role="radio" aria-checked="' + (x.port === p) + '" class="' + (x.port === p ? "on" : "") + '" data-tlport="' + x.port + '">' + x.port + '</button>'; }).join("") + '</div></div>'
      + '<div class="tw-tabs">' + [["run", "Run"], ["build", "Build"], ["drivers", "Drivers"], ["presets", "Presets"], ["phones", "Phones"]].map(function (x) { return '<button type="button" class="' + (x[0] === sg ? "on" : "") + '" data-tlseg="' + x[0] + '">' + x[1] + '</button>'; }).join("") + '</div>';
    var body = sg === "build" ? buildPage(p) : sg === "drivers" ? driversPage(p) : sg === "presets" ? presetsPage(p) : sg === "phones" && W.MeridianPhones ? W.MeridianPhones.page(m) : runPage(p);
    var fp = L.fp === "cmake" ? cmakePanel() : L.fp === "share" ? sharePanel() : L.fp === "engines" && W.MeridianEnginesKnown ? enginesPanel() : "";
    return '<div class="tw-page tw-llama">' + head + '<div class="tw-body">' + body + '</div>' + fp + '</div>';
  }
  function repaint() { paint(); }
  function wire() {
    if (MeridianPage.need("search.model") && isSearch(port()) && seg() === "run") MeridianPage.need("search.model").wire(repaint);
    if (!L.read && MP() && typeof termuxFree === "function" && termuxFree()) { L.read = true; MeridianEngines.script(MP().statusScript(), 10, { from: "models" }).then(function (r) { MP().take(r.out); if (xsheet === "phone") paint(); }); }
  }
  /* the backends' switches are written to ~/.meridian/env a moment after the last change (one Termux job) */
  function envSoon() {
    clearTimeout(L.envT);
    L.envT = setTimeout(function () {
      var T = TP(), b = T.cfg(); if (typeof termuxFree === "function" && !termuxFree()) { envSoon(); return; }
      try { if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").quiet(); } catch (x) { }
      MeridianEngines.script(T.envScript(b), 60, { from: "models" }).then(function (r) {
        var ok = T.envApplied && T.envApplied(r);
        b.envDirty = !ok;
        L.envMsg = ok ? "" : "Could not apply the runtime settings; they remain marked as changed. " + String(r && r.out || "Termux did not answer.").trim();
        saveX(); if (xsheet === "phone" && seg() === "drivers") paint();
      }, function (err) {
        b.envDirty = true; L.envMsg = "Could not apply the runtime settings: " + String(err || "Termux failed");
        saveX(); if (xsheet === "phone" && seg() === "drivers") paint();
      });
    }, 1500);
  }
  function on(ev, sel2, fn) { D.addEventListener(ev, function (x) { var t = x.target && x.target.closest && x.target.closest(sel2); if (t && t.closest(".tw-page,.tw-fp")) fn(t, x); }, true); }
  on("click", "[data-tlport]", function (t) { X.llamaPort = Number(t.getAttribute("data-tlport")); var m = modelOf(X.llamaPort); if (m && MeridianPage.need("chat.phonepage")) MeridianPage.need("chat.phonepage").llamaFor(m.id); L.fp = ""; saveX(); paint(); });
  on("click", "[data-tlseg]", function (t) { X.llamaSeg = t.getAttribute("data-tlseg"); L.fp = ""; saveX(); paint(); });
  on("click", "[data-tlfp]", function (t) { L.fp = t.getAttribute("data-tlfp"); L.g = ""; paint(); });
  on("click", "[data-tlfpg]", function (t) { L.g = t.getAttribute("data-tlfpg"); paint(); });
  on("click", "[data-tlfpx]", function () { L.fp = ""; paint(); });
  /* 3.0.37 the merged options: one control writes the llama-server options it stands for */
  function setTune(i, patch, k) { var m = X.mesh.models[Number(i)]; if (!m) return; m.tune = Object.assign({}, m.tune || {}, patch); if (X.mesh.loaded === m.id) m.dirty = true; saveX(); if (typeof MeridianPage.need("residency.syncSoon") === "function") MeridianPage.need("residency.syncSoon")(); L.flash = { k: k, at: Date.now() }; paint(); }
  on("click", "[data-tlown]", function (t) {
    var m = X.mesh.models[Number(t.getAttribute("data-tlown"))]; if (!m) return;
    mfConfirm("Put " + m.name + " back to Meridian's own settings? What you changed for it is forgotten; the model stays.", { ok: "Put back" }).then(function (y) { if (!y) return; m.tune = {}; saveX(); paint(); toast("Meridian's own settings are back. Reload the port to use them."); });
  });
  on("click", "[data-tlrun]", function (t) { X.llamaRun = t.getAttribute("data-tlrun"); saveX(); paint(); });
  on("change", "[data-tlload]", function (t) { var v = t.value; setTune(t.getAttribute("data-tlload"), { mlock: v === "lock" || v === "both" ? "on" : "", mmap: v === "read" || v === "both" ? "off" : "" }, "load"); });
  on("change", "[data-tlmoe]", function (t) { var v = t.value; setTune(t.getAttribute("data-tlmoe"), { moe: v === "off" ? "off" : "", ncmoe: /^n:/.test(v) ? v.slice(2) : "" }, "moe"); });
  on("change", "[data-tlslots]", function (t) { var v = String(t.value || "").trim(); if (v && !/^\d{1,5}$/.test(v)) { toast("Write the size in MB, or 0 for off"); return; } setTune(t.getAttribute("data-tlslots"), v === "0" ? { slots: "off", slotcap: "" } : { slots: "", slotcap: v }, "slots"); });
  on("change", "[data-tlsched]", function (t) { var v = t.value; if (v === "own") return; setTune(t.getAttribute("data-tlsched"), v === "quiet" ? { prio: "0", poll: "0", cpustrict: "" } : v === "fast" ? { prio: "2", poll: "100", cpustrict: "on" } : { prio: "", poll: "", cpustrict: "" }, "sched"); });
  on("change", "[data-tlsamp]", function (t) { var v = t.value; if (v === "custom") return; setTune(t.getAttribute("data-tlsamp"), SAMP[v] ? Object.assign({}, SAMP[v]) : { temp: "", topk: "", topp: "", minp: "" }, "samp"); });
  /* a model setting: chat.js saves it (data-xmt, data-xmthink); the row says so */
  on("change", "[data-xmt],[data-xmthink]", function (t) { var o = t.closest(".tw-opt"); if (o) setTimeout(function () { flash(o.getAttribute("data-twk")); }, 0); });
  on("change", "[data-twb]", function (t) { var b = TP().cfg(), k = t.getAttribute("data-twb"); b[k] = t.hasAttribute("data-inv") ? !t.checked : t.checked; saveX(); L.flash = { k: "b." + k, at: Date.now() }; paint(); });
  on("change", "[data-twv]", function (t) { var b = TP().cfg(), k = t.getAttribute("data-twv"); b[k] = String(t.value || "").trim(); saveX(); L.flash = { k: "b." + k, at: Date.now() }; paint(); });
  on("click", "[data-twm]", function (t) { var a = t.getAttribute("data-twm").split("|"), b = TP().cfg(), l = b[a[0]], i = l.indexOf(a[1]); if (i >= 0) l.splice(i, 1); else l.push(a[1]); saveX(); L.flash = { k: "b." + a[0], at: Date.now() }; paint(); });
  on("change", "[data-twdrv]", function (t) { var b = TP().cfg(); b.driver = t.value; b.envDirty = true; saveX(); L.flash = { k: "drv", at: Date.now() }; envSoon(); paint(); });
  on("change", "[data-twenv]", function (t) {
    var T = TP(), b = T.cfg(), k = t.getAttribute("data-twenv"), x = T.runEnv.find(function (y) { return y.k === k; });
    var v = t.type === "checkbox" ? (t.checked ? "1" : "") : String(t.value || "").trim();
    if (v && x && !x.rx.test(v)) { toast("Not a value " + k + " takes"); t.value = b.env[k] || ""; return; }
    if (v) b.env[k] = v; else delete b.env[k];
    b.envDirty = true; saveX(); flash("env." + k); envSoon();
  });
  on("click", "[data-twflag]", function (t) { toast(t.getAttribute("data-twflag")); });
  on("click", "[data-twpart]", function (t) { var k = t.getAttribute("data-twpart"); L.parts[k] = !L.parts[k]; paint(); });
  on("click", "[data-twsave]", function () {
    var T = TP(), nm = ((D.getElementById("twpname") || {}).value || "").trim(); if (!nm) { toast("Give the preset a name"); return; }
    if (!Object.keys(L.parts).some(function (k) { return L.parts[k]; })) { toast("Choose what to save"); return; }
    var pr = T.capture(modelOf(port()), L.parts); pr.name = nm.slice(0, 40);
    var l = T.saved(), at = l.findIndex(function (x) { return x.name === pr.name; }); if (at >= 0) l[at] = pr; else l.push(pr);
    saveX(); L.presMsg = "Saved \"" + pr.name + "\"."; paint();
  });
  on("click", "[data-twload]", function (t) {
    var T = TP(), pr = T.builtin.concat(T.saved())[Number(t.getAttribute("data-twload"))]; if (!pr) return;
    var did = T.apply(pr, modelOf(port())); L.presMsg = "\"" + pr.name + "\" loaded on port " + port() + ": " + (did.join(", ") || "nothing to change") + "." + (pr.env || pr.driver ? " The drivers are written now." : "");
    if (pr.env || pr.driver) envSoon(); saveX(); paint();
  });
  on("click", "[data-twdel]", function (t) { var T = TP(), i = Number(t.getAttribute("data-twdel")), pr = T.saved()[i]; if (!pr) return; mfConfirm("Delete the preset \"" + pr.name + "\"?", { ok: "Delete", danger: true }).then(function (ok) { if (!ok) return; T.saved().splice(i, 1); saveX(); L.presMsg = "Deleted."; paint(); }); });
  on("click", "[data-twcopy]", function () { var t = D.getElementById("twjson"); try { navigator.clipboard.writeText(t.value); } catch (x) { } toast("Copied"); });
  on("click", "[data-twimport]", function () { var T = TP(), o = null; try { o = JSON.parse(D.getElementById("twjson").value); } catch (x) { o = null; } var pr = T.clean(o); if (!pr) { toast("That is not a preset"); return; } T.saved().push(pr); saveX(); L.presMsg = "Imported \"" + pr.name + "\". Load it to use it."; L.fp = ""; paint(); });

  if (W.MeridianEnginesKnown) W.MeridianEnginesKnown.wire(paint);
  if (W.MeridianPhones) W.MeridianPhones.wire(function () { return modelOf(port()); }, paint);

  W.MeridianLlama = { page: page, wire: wire, port: port, ESS: ESS, BASIC: BASIC, SAMP: SAMP, open: function (p, s) { if (p) X.llamaPort = Number(p); if (s) X.llamaSeg = s; L.fp = ""; }, fastPick: function (id, g) { L.fp = id || ""; L.g = g || ""; } };
})(window);
