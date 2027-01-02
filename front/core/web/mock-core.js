/* Sample MeridianCore, only when the page is opened with ?mock=1. The same two functions as the Java bridge. */
(function (W) {
  "use strict";
  if (!/[?&]mock=1(?:&|$)/.test(location.search)) return;
  var mode = "write";
  var seq = 0;
  function item(id, level, title, why, fix, auto, where) {
    return { id: id, level: level, title: title, why: why, fix: fix, auto: auto, where: where, triesToday: 0, autoNow: false };
  }
  var items = [
    item("ledger", 2, "Check the knowledge database and the Trust Ledger again before anything else is written", "The apps' writes wait until that check passes, so a damaged card cannot spread into the other apps on this phone.", "Check the knowledge database and the Trust Ledger again", true, null),
    item("board:care/supervisor:port-8086", 2, "Port 8086 did not stay up", "Seen: Core started it 3 times in 10 minutes and stopped trying.", "Start port 8086 again and watch whether it stays", true, null),
    item("search", 1, "Search by meaning is off", "The embedding server on this phone is not answering.", "Start it", false, null),
    item("theme", 2, "Theme was not published", "prm.theme has no envelope yet.", null, false, "Open Chat once so it publishes the theme.")
  ];
  items[0].last = { outcome: "FAIL", note: "still down" };
  /* ?health=startup: the start-up check's findings (care/health SelfCheck), its words as Java says them */
  if (/[?&]health=startup(?:&|$)/.test(location.search)) items = [
    item("termux-missing", 2, "Termux is not installed.", "Models, search and Parallel's sandbox all run in Termux, so they wait until it is there.", "Set up Termux: Core downloads Termux and Termux:API from Termux's GitHub, checks them, and Android asks you to confirm each install", false, "Core › Setup › Set up Termux"),
    item("setup", 2, "Setup is not finished (2 items)", "Downloads source code. git is not installed; Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone. The steps are listed in Setup.", "Continue setup", true, "setup"),
    item("portmodel:8081", 2, "A model port has no model: 8081.", "Seat 2 (8081): seat2.gguf is not on the phone. Jobs for this port go to another seat or wait until it has one.", null, false, "Core › Models › Model ports: pick a model that is on the phone, or download it again"),
    item("notify", 1, "Core may not show notifications.", "Long work (the Coder, the Fixer, the Lab, Media) and Core's repairs tell you their progress in a notification; without it you see it only in the app.", "Open Android's notification settings for Core, where you allow them", false, "Android Settings › Apps › Meridian Core › Notifications")
  ];
  /* online access as OnlineApi answers it: on brings an address, then an agent that asks to come in, then its first question */
  var mockDoor = { on: false, address: "", agents: [], waiting: [], question: null, ended: "" };
  function mockOnline(op, a) {
    var g = mockDoor, why = "";
    if (op === "trip") return { ok: true, live: false, trip: qv("trip") === "none" ? null : { ms: 754000, steps: 8, failed: 1, memLow: 2310, hotFirst: 23, hotMost: 39.4, held: 0.62, helperGone: 0, list: ["back_to_chat", "phone_touch", "run_command", "phone_look", "app_open", "phone_look", "app_log", "phone_status"].map(function (t, i) { return { at: 1798370000000 - i * 9000, who: "Claude", tool: t, what: t === "phone_touch" ? "do=tap x=219 y=640" : "", ms: 180 + i * 260, ok: i !== 2, why: i === 2 ? "Termux did not finish" : "" }; }) } };
    if (op === "on") { g = mockDoor = { on: true, address: "", agents: [], waiting: [], question: null, ended: "", looks: 0 }; }
    else if (op === "answer") { if (g.letter && g.letter.id === a.id && !g.letter.over) g.letter = Object.assign({}, g.letter, { over: true, answer: a.text }); else why = "That question is over."; }
    else if (op === "off") mockDoor = g = { on: false, address: "", agents: [], waiting: [], question: null, ended: "" };
    else if (op === "allow" || op === "refuse") {
      if (g.question && g.question.id === a.id) g.question = null;
      else if (g.waiting.length && g.waiting[0].id === a.id) { g.waiting = []; if (op === "allow") { g.agents = [{ grant: "g1", name: "Claude", host: "claude.ai", since: 1, last: 1, calls: 3 }]; g.question = { id: "do-1", client: "Claude", tool: "run_command", text: "command:\nls ~/projects" }; } }
      else why = "That question is over.";
    } else if (op === "revoke") g.agents = [];
    else if (g.on && !g.address && ++g.looks > 1) { g.address = "https://sample-address.trycloudflare.com/mcp"; g.waiting = [{ id: "w1", name: "Claude", host: "claude.ai", number: 427 }]; }
    return { ok: !why, why: why, on: g.on, address: g.address, agents: g.agents, waiting: g.waiting, question: g.question, shut: false, tools: g.on && g.looks > 1 ? 14 : 0, toolsWhy: "", minutesLeft: 119, ended: g.ended, letter: g.letter || (qv("letter") === "1" ? g.letter = { id: "say-1", client: "Claude", text: "Oba modela rade. Koji da stavim prvi u snimku?", at: 1798370000000, question: true, offers: ["MiniCPM", "Qwen 4B"] } : null), canAsk: true, net: true };
  }
  var left = [];
  var last = {};
  var busy = {};
  var mockFit = true, mockMeridianMode = false, mockModeAuto = false, mockLights = "on";
  function health() {
    var need = 0, look = 0;
    items.forEach(function (it) { if (it.level === 1) need++; else look++; });
    return {
      ok: need === 0, mode: mode, suspended: false,
      summary: need ? need + " thing" + (need === 1 ? "" : "s") + " need you." : "Nothing needs you.",
      needYou: need, worthALook: look, at: Date.now(),
      items: items, left: left, busy: busy, last: last,
      repairs: { days: 30, pass: 1, fail: 0 }
    };
  }
  function tree(name) { return { ok: true, name: name, at: Date.now(), note: "sample, from the mock" }; }
  var mockTools = false;
  var mockSelfTest = { running: qv("selftest") === "running", size: qv("selftest") === "running" ? "quick" : "", startedAt: qv("selftest") === "running" ? Date.now() - 12000 : 0, reportPath: "/data/user/0/com.meridian.core/files/selftest/report.txt", downloadPath: "Download/Meridian/selftest-20261220-1500.txt", hasReport: qv("selftest") !== "running", interrupted: false, result: qv("selftest") === "running" ? "" : "PASS", reportAt: qv("selftest") === "running" ? 0 : Date.now() - 600000, summary: qv("selftest") === "running" ? "" : "Self-Test (quick)\nResult: PASS" };
  var mockOld = [{ path: "/data/data/com.termux/files/home/.meridian/reranker-old.sh", what: "left by an older Meridian", bytes: 4 }];
  /* a stand-in only: the real line is Java's (phone/termux-jobs PageJob.linkLine), handed over by Core */
  var TERMUX_LINE = "sample: allow-external-apps=true, then Termux opens Core again";
  function qv(name) {
    var m = new RegExp("[?&]" + name + "=([^&]*)").exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
  }
  /** ?gate= picks one card. The words are SelfCheck.termuxStep's; the choice is not made here. */
  function mockGate(id) {
    if (id === "termux") return {
      id: "termux", title: "Termux is not installed.",
      words: "Termux and its add-ons must come from the same place.",
      link: "https://f-droid.org/packages/com.termux/", linkName: "Termux on F-Droid",
      link2: "https://github.com/termux/termux-app/releases", link2Name: "Termux on GitHub"
    };
    if (id === "termuxapi") return {
      id: "termuxapi", title: "Termux:API is not installed.",
      words: "Phone features need Termux:API, from the same place as Termux.",
      link: "https://f-droid.org/packages/com.termux.api/", linkName: "Termux:API on F-Droid",
      link2: "https://github.com/termux/termux-api/releases", link2Name: "Termux:API on GitHub"
    };
    if (id === "permission") return {
      id: "permission", title: "Core is not allowed to run commands in Termux.",
      words: "Android asks once: Run commands in Termux."
    };
    if (id === "external") return {
      id: "external", title: "Termux is not accepting commands from other apps.",
      words: "Copy this line into Termux and press Enter. Core sees it from the next job; you do not have to say it worked.",
      copy: TERMUX_LINE
    };
    return null;
  }
  /* what the Mind learned, newest first (knowledge.learned): 12 records of four kinds */
  var mockLearned = [];
  ["card", "skill", "card", "ctx", "card", "doc", "card", "skill", "card", "card", "ctx", "card"].forEach(function (k, i) {
    mockLearned.push({ id: k.charAt(0) + "-" + (100 + i), kind: k, title: "Learned record " + (i + 1), trust: i % 3 ? "OBSERVED" : "VERIFIED", app: i % 2 ? "parallel" : "chat", hits: 12 - i, at: 1766300000000 - i * 3600000 });
  });
  var mockAsked = {};   /* setup.answer: asked once (MeridianSetup.answer) */
  function mockSetup() {
    var g = mockGate(qv("gate"));
    if (g) return { gate: g, ready: false };
    return {
      lines: [
        { id: "pkg:llama-cpp", state: "ok", words: "Runs the AI models on the phone. llama-cpp is installed (0.0.1)." },
        { id: "pkg:python", state: "ok", words: "Runs Meridian's search and helper scripts. python is installed (3.12.0)." },
        { id: "pkg:shaderc", state: "missing", words: "Lets the models use the graphics chip (Vulkan): compiles its shaders. shaderc is not installed." },
        { id: "pkg:clinfo", state: "missing", words: "Checks what the graphics chip offers over OpenCL. clinfo is not installed." },
        { id: "model:embedding", state: "missing", words: "Qwen3-Embedding-0.6B-Q8_0.gguf is not on the phone." },
        { id: "bin:8080", state: "ok", words: "The main build is installed." },
        { id: "bin:8082", state: "old", words: "The cpu build is out of date." },
        { id: "search:index", state: "partial", words: "The search index is half built (1 of 2 cards)." },
        { id: "search:up", state: "down", words: "Search does not answer." },
        { id: "termux:api", state: qv("api") === "0" ? "missing" : "ok", words: qv("api") === "0" ? "Termux:API is not installed." : "Termux:API is installed." }
      ],
      old: mockOld.slice(), download: 9122816,
      presets: [{ id: "qwen3.5-4b-meridian14", title: "Qwen3.5-4B with Meridian's 14 fine-tuned LoRA adapters", available: true, gb: 3.2,
        installed: false, asked: !!mockAsked["qwen3.5-4b-meridian14"], busy: mockAsked["qwen3.5-4b-meridian14"] === "yes" && qv("busy") === "1" }],
      tools: ["binutils", "radare2", "openjdk-21", "clang", "make", "jadx"].map(function (t) { return { id: "tool:" + t, state: mockTools || t === "binutils" ? "ok" : "absent", words: t }; }),
      ready: qv("ready") === "1",
      steps: qv("job") === "1" ? [{ id: "termuxsetup", state: "running", title: "Termux's part", detail: "5/8 Search by meaning: reading every card once — 412 / 3553", progress: 412 / 3553 }] : []
    };
  }
  /* a sample profile in hardware/platform's shape (the values of its constructed test reads), and readings that move */
  var mockPlat = { v: 1, at: Date.now() - 3600000, key: "1|sample|2026-11-01|shell", level: qv("level") === "app" ? "app" : "shell",
    caps: { model: "SM-S942B", name: "Galaxy S26", soc: "s5e9965", socMaker: "Samsung", abi: "arm64-v8a", cores: 10,
      clusters: [{ cpus: "0 1 2 3 4 5", n: 6, minMHz: 400, maxMHz: 2750 }, { cpus: "6 7 8", n: 3, minMHz: 600, maxMHz: 3250 }, { cpus: "9", n: 1, minMHz: 700, maxMHz: 3800 }],
      cpuFlags: ["asimddp", "i8mm", "bf16", "sve2", "sme2"], gpu: "Samsung Xclipse 960", gpuVendor: "Samsung", gles: "3.2", vulkan: "1.3.306",
      vk: { fp16: true, int8: true, intDot: true, coopmat: false, bf16: false, subgroup: 64, sharedMem: 65536 }, ramMb: 11264, storage: "UFS 4.1",
      npu: { present: true, vendor: "Samsung NPU (Exynos AI)", usable: false, why: "Not used: this NPU is reached through Samsung's runtime, not llama.cpp.", read: true } },
    sections: [
      { id: "identity", title: "Device Identity", rows: [{ k: "Marketing name", v: "Galaxy S26", src: "prop" }, { k: "Model", v: "SM-S942B", src: "prop" }, { k: "Device", v: "m1s", src: "app" }] },
      { id: "soc", title: "SoC Information", rows: [{ k: "SoC", v: "s5e9965", src: "prop" }, { k: "SoC maker", v: "Samsung", src: "prop" }, { k: "Chip name", v: "", src: "none", need: "shell" }] },
      { id: "gpu", title: "GPU Architecture", rows: [{ k: "GPU", v: "Samsung Xclipse 960", src: "shell", verification: "observed" }, { k: "Subgroup size", v: "64", src: "shell", verification: "observed" }, { k: "Vendor", v: "Samsung", src: "derived", verification: "inferred" }] },
      { id: "engine", title: "For the AI Engine", rows: [{ k: "Vulkan fp16", v: "yes", src: "derived", verification: "inferred", capability: "ggml-vulkan can run fp16 shaders.", limitation: "The driver's answer to Android; a run of the GPU build proves it." }, { k: "Vulkan matrix cores", v: "no", src: "derived", verification: "inferred", limitation: "No cooperative-matrix path for ggml-vulkan." }] },
      { id: "measured", title: "Measured by Meridian", rows: [{ k: "Port 8080 · gpu build", v: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf · reading 412.0 t/s · writing 18.5 t/s · 2310 MB RAM", src: "measured", verification: "verified", at: Date.now() - 86400000, capability: "This build ran on this phone with these numbers.", limitation: "Measured by a benchmark; real use has not confirmed it yet." }] },
      { id: "npu", title: "NPU & AI Acceleration", rows: [{ k: "NPU", v: "Samsung NPU (Exynos AI)", src: "shell" }, { k: "Used by Meridian", v: "Not used: reached through Samsung's runtime, not llama.cpp.", src: "derived" }] },
      { id: "memory", title: "Memory Architecture", rows: [{ k: "RAM (the kernel's total)", v: "11,264 MB", src: "sys" }, { k: "RAM type", v: "", src: "none" }] }
    ], props: { "ro.soc.model": "s5e9965", "ro.product.model": "SM-S942B" }, features: "fp asimd asimddp i8mm bf16 sve2 sme2" };
  var mockTurbo = { n: 0, on: false, job: "", id: "" };
  var mockTx = { n: 0 };
  var mockT0 = Date.now(), mockTheme = null, mockAu = { enabled: true, on: false, permission: true, wake: { on: true, high: false, status: "off" }, voice: { ready: true, speaking: false, bargeIn: true }, learning: true, revision: 4, pending: 2,
    models: { ears: { title: "Her ears (speech to text)", ready: true, mb: 70 }, wake: { title: "Wake word", ready: true, mb: 4 }, voice: { title: "Her voice", ready: false, mb: 64 } } };
  function mockTlm() {
    var t = (Date.now() - mockT0) / 1000, w = function (a, b, p) { return Math.round((a + b * Math.sin(t / p)) * 10) / 10; };
    return { at: Date.now(), zones: [], heat: w(35, 2, 11), cpu: w(41, 4, 9), gpu: w(37, 3, 13), battery: w(31, 1, 30), status: 0, memTotal: 11534336, memAvail: Math.round(4300000 + 600000 * Math.sin(t / 17)),
      swapTotal: 8388604, swapFree: 7000000, psi: { some: 3.2, full: 0.4 }, ramPlusMB: 8192, physicalAvailPct: 38, availPct: 59, physicalUsedPct: 62, memUsedPct: 41, ramPlusEnabled: true, batt: { level: 76, status: 3, health: 2 }, gpuBusy: Math.round(30 + 25 * Math.abs(Math.sin(t / 7))),
      disk: { dataTotal: 233000000, dataFree: 183000000 },
      clk: "C|/sys/devices/system/cpu/cpufreq/policy0|0 1 2 3 4 5|" + Math.round(1200000 + 800000 * Math.abs(Math.sin(t / 5))) + "|2750000|2750000|400000|512\nC|/sys/devices/system/cpu/cpufreq/policy6|6 7 8|" + Math.round(1500000 + 900000 * Math.abs(Math.sin(t / 8))) + "|3250000|3250000|600000|870\nC|/sys/devices/system/cpu/cpufreq/policy9|9|" + Math.round(2000000 + 1200000 * Math.abs(Math.sin(t / 11))) + "|3800000|3800000|700000|1024\n" };
  }
  var mockPb = [["pb-evidence-first-debugging", "Evidence-first debugging", "OBSERVED"], ["pb-test-first-repair", "Test-first repair", "OBSERVED"], ["pb-regression-guard", "Regression guard", "SOURCE"]];
  var heatRule = { on: true, limit: 55, cool: 40, waitMin: 5, own: { media: 48 } };
  function mockAnswers() { var out = []; for (var i = 0; i < 30; i++) { var q = [["MiniCPM5-15B-A2.5B", 8080, 17], ["Qwen3.5-4B", 8081, 14], ["gpt-oss-20b", 8080, 8.7], ["Qwen3.6-35B-A3B", 8080, 5.3]][(i * 7 + (i >> 2)) % 4]; out.push({ at: 1766990000000 + i * 540000, port: q[1], model: q[0], app: i % 3 ? "chat" : "parallel", tps: Math.round((q[2] + Math.sin(i) * 0.9) * 10) / 10, wrote: 80 + i * 9, pps: 140 + i, read: 400 }); } return out; }
  function call(method, argsJson) {
    var a = {}; try { a = JSON.parse(argsJson || "{}") || {}; } catch (e) { a = {}; }
    var r;
    if (method === "health.state") r = health();
    else if (method === "health.evidence") r = { ok: true, id: a.id, port: 0, text: "Sample record of " + a.id + "\n\n# Core's own decisions, newest first\n28.12. 02:51:07  the Supervisor stopped trying  no answer\n28.12. 02:48:12  restarted  no answer\n\n# Port 8086 on the phone now\nprocess: 21877 01:21:40 119000 python vector-search-server.py --port 8086\nanswer: {\"ready\":true,\"vectors\":3544} in 0.004 s" };
    else if (method === "gov.state") r = { ramBudgetMb: 6144, tempC: 33.5, batteryPct: 84, charging: false, wifi: true, leases: [{ id: "1", job: "model:8080", rank: "interactive", needs: "4.2 GB RAM, GPU", state: "running" }, { id: "2", job: "caretaker", rank: "background", needs: "512 MB RAM", state: "waiting", why: "interactive model holds the GPU" }] };
    else if (method === "heat.state" || method === "heat.set") {
      if (a.on != null) heatRule.on = a.on; if (a.limit) heatRule.limit = a.limit; if (a.cool) heatRule.cool = Math.min(a.cool, heatRule.limit - 2); if (a.wait != null) heatRule.waitMin = a.wait;
      if (a.work) { if (a.own) heatRule.own[a.work] = a.own; else delete heatRule.own[a.work]; }
      r = { on: heatRule.on, now: 37.4, limit: heatRule.limit, cool: heatRule.cool, waitMin: heatRule.waitMin, top: 60, work: [["models", "Models that answer"], ["coder", "Coder"], ["fixer", "Fixer"], ["media", "Media"], ["tests", "Benchmarks and speed tests"], ["jobs", "Builds and indexing"]]
        .map(function (w) { var l = heatRule.own[w[0]] || heatRule.limit; return { id: w[0], name: w[1], limit: l, own: !!heatRule.own[w[0]], held: heatRule.on && 37.4 >= l }; }) };
    }
    else if (method === "board.state") r = { facts: [{ owner: "hardware/memory-guard", part: "share", state: "ok", words: "1 heavy job runs, 1 wait.", have: "4.2 GB of 6.0 GB RAM" }, { owner: "core/ports", part: "8080", state: "ok", words: "Port 8080 is up.", have: "MiniCPM5-15B" }], forced: !!a.force };
    else if (method === "health.leave") {
      items = items.filter(function (it) { if (it.id === a.id) { left.push(it); return false; } return true; });
      r = { ok: true };
    } else if (method === "health.mode") {
      if (a.mode !== "read" && a.mode !== "write") r = { ok: false, why: "mode" };
      else { mode = a.mode; r = { ok: true }; }
    } else if (method === "roster") r = {
      at: Date.now(), topo: "sample", core: { version: "4.0.0" },
      apps: {
        chat: { status: "IDLE", synced: true, why: "synchronized", works: "", seen: Date.now(), version: "4.0.0", mods: [], miss: [] },
        gaming: { status: "MISSING", synced: false, why: "not installed", works: "", seen: 0, version: "", mods: [], miss: [] },
        parallel: { status: "IDLE", synced: true, why: "synchronized", works: "The Coder writes a page", seen: Date.now(), version: "4.0.0", mods: [], miss: [] },
        nullcloud: { status: "REGISTERED", synced: false, why: "installed; it has not checked in with Core yet (open it once)", works: "", seen: 0, version: "4.0.0", mods: [], miss: [] }
      }
    };
    else if (method === "termux.install") { mockTx.n = 0; r = { ok: true }; }
    else if (method === "termux.link") { mockTx.linked = (mockTx.linked || 0) + 1; r = { ok: true }; }
    else if (method === "termux.install.reopen") { mockTx.reopened = (mockTx.reopened || 0) + 1; r = { ok: true }; }
    else if (method === "termux.install.remove") { mockTx.removed = a.pkg; r = { ok: true }; }
    else if (method === "termux.install.state") {
      var all = [{ title: "Termux: the newest release", state: "done", words: "termux-app_v0.118.3+github-debug_arm64-v8a.apk (v0.118.3), 35.1 MB." },
        { title: "Termux: download", state: "done", words: "Checked: its SHA-256 is the one the release publishes." },
        { title: "Termux: install", state: "done", words: "Termux is installed." },
        { title: "Termux:API: the newest release", state: "done", words: "termux-api-app_v0.53.0+github.debug.apk (v0.53.0), 8.6 MB." },
        { title: "Termux:API: download", state: "done", words: "Checked: its SHA-256 is the one the release publishes." },
        { title: "Termux:API: install", state: "done", words: "Termux:API is installed." },
        { title: "Termux is ready", state: "done", words: "Termux and Termux:API are installed." }];
      mockTx.n = Math.min(all.length, mockTx.n + 3);
      r = { ok: true, running: mockTx.n < all.length, result: mockTx.n < all.length ? "" : "ready", steps: all.slice(0, mockTx.n), termux: false, api: false, canInstall: true, waiting: false, offerOpen: false, remove: [] };
      if (qv("termux") === "installed") { r.termux = true; r.api = true; r.running = false; r.result = "ready"; }
      /* ?termux=shared: Android refused Termux because Termux:Boot from F-Droid is still installed */
      if (qv("termux") === "shared") r = { ok: true, running: false, result: "failed: Android did not install Termux: Termux:Boot is still installed from another source (F-Droid or the Play Store), and Termux and its add-ons must all come from one place. Remove it with the button below, then tap Set up Termux again.",
        steps: [{ title: "Termux: install", state: "failed", words: "Android did not install Termux: Termux:Boot is still installed from another source." }], termux: false, api: false, canInstall: true, waiting: false, offerOpen: false, remove: [{ pkg: "com.termux.boot", name: "Termux:Boot" }] };
      /* ?termux=waiting: Android's install screen has waited 15 s with no answer */
      if (qv("termux") === "waiting") r = { ok: true, running: true, result: "", steps: [{ title: "Termux: install", state: "running", words: "Android asks you to confirm: tap Install." }], termux: false, api: false, canInstall: true, waiting: true, offerOpen: true, remove: [] };
    }
    else if (method === "setup.state" || method === "setup.check") r = mockSetup();
    else if (method === "setup.permit") r = { ok: true };
    else if (method === "setup.removeOld") {
      mockOld = mockOld.filter(function (o) { return o.path !== a.path; });
      r = mockSetup();
      r.ok = true;
    }
    else if (method === "setup.answer") { if (a.id) mockAsked[a.id] = a.yes === false ? "no" : "yes"; r = { ok: true, step: a.step || "", answer: a.answer || "" }; }
    else if (method === "setup.tools" || method === "setup.all") { mockTools = true; r = { ok: true }; }
    else if (method === "care.last") r = { at: Date.now(), focus: "resting", load: 0.1, allowFiles: false, rest: { day: "Mon", from: "02:00", hours: 5, sure: true }, pending: [{ task: "cache", what: "Clear Core's temporary files older than 3 days (41 MB)" }],
      last: { at: Date.now() - 7200000, rest: true, manual: false, ran: [{ task: "rollup", ok: true, ms: 420, note: "120 outcomes folded" }, { task: "optimize", ok: true, ms: 1900, note: "index compacted" }, { task: "learn", ok: false, ms: 60, note: "Termux did not answer" }], skipped: [{ task: "vacuum", why: "not worth it now" }] } };
    else if (method === "learn.state") r = { lastAt: 1766900000000, waiting: 14 };
    else if (method === "survival") r = { state: "ok", reasons: [], checked: Date.now(), databases: "four databases (learning, fixes, knowledge, ledger), each 1 writer + 3 readers", knowledgeWaits: "none over 50 ms in 1204 calls", tasks: { "core.work": { threads: 2, busy: 1, peakBusy: 3, waiting: 0, longestLine: 0, refused: 0, maxThreads: 16, maxWaiting: 32 } } };
    else if (method.indexOf("online.") === 0) r = mockOnline(method.slice(7), a);
    else if (method === "net.probe") r = { wifi: true, dns: "127.0.0.1", note: "mock probe" };
    else if (method === "core.info") r = { version: "4.0.0", code: 165, package: "com.meridian.core", upMs: 120000, memory: "NORMAL, RAM 20.3% free, Core 212 MB, swap 512 of 8192 MB used", battery: 312 };
    else if (method === "google.kept") { var K = [{ id: "google-1", title: "How do I keep a service alive on Android 16?", from: "Gemini", "private": false, size: 820 }, { id: "google-2", title: "What is on my calendar this week?", from: "Gemini", "private": true, size: 240 }]; r = (a.op === "get" ? Object.assign({}, K.filter(function (x) { return x.id === a.id; })[0], { text: "MOCK text of what GleGoo made." }) : { rows: K }); }
    else if (method === "google.state" || method === "google.rule") {
      W.mockGoogle = W.mockGoogle || { online: true, meridian: "ask", installed: true, services: [["gemini", "Gemini", "Ask, show it a picture or a file, and let it work with your Google.", "gemini", ""], ["colab", "Colab", "Run Python on a computer at Google.", "yours", ""], ["drive", "Drive", "Find, read and keep files.", "yours", ""], ["gmail", "Gmail", "Search, read, write and send mail.", "yours", ""], ["calendar", "Calendar", "See and plan your days.", "yours", ""], ["docs", "Docs", "Read and edit documents.", "yours", ""], ["sheets", "Sheets", "Read and fill tables.", "yours", ""], ["slides", "Slides", "Read and edit presentations.", "yours", ""], ["tasks", "Tasks", "Your lists of things to do.", "yours", ""], ["chat", "Google Chat", "Read and write messages.", "yours", ""], ["people", "Contacts", "Look up people you know.", "yours", ""], ["workspace", "Search my Google", "One question to Drive, Gmail, Calendar and Chat together.", "yours", ""], ["maps", "Maps", "Places, routes and the weather.", "yours", ""], ["home", "Home", "The lights and devices of your Google Home.", "yours", ""], ["devknow", "Google's manuals", "Every handbook for developers Google has, asked in plain words.", "make", "open"], ["design", "Colors, icons and fonts", "Color schemes, Material icons and Google Fonts.", "make", "open"], ["stitch", "Stitch", "Designs the screens of an app from a description.", "make", ""], ["mapscode", "Maps for programmers", "How to build Google Maps into an app.", "make", "open"], ["healthdev", "Health for programmers", "How to build with Google's health data.", "make", "open"], ["homedev", "Home for programmers", "How to build with Google Home.", "make", "open"], ["paydev", "Pay and Wallet", "Google Pay and Wallet for a shop.", "make", ""], ["androidmgmt", "Managed phones", "Phones a company manages.", "make", ""], ["bigquery", "BigQuery", "Questions to very large tables.", "cloud", ""], ["compute", "Compute Engine", "Computers you rent.", "cloud", ""]].map(function (x) { return { id: x[0], name: x[1], about: x[2], group: x[3], rule: x[4] ? "read" : "ask" }; }), seen: [{ at: Date.now(), service: "drive", tool: "search_files", kind: "read", out: 120, in: 48211, end: "sent" }] };
      if (method === "google.rule" && a.service === "meridian") W.mockGoogle.meridian = a.rule;
      if (method === "google.rule") W.mockGoogle.services.forEach(function (x) { if (x.id === a.service || x.group === "cloud" && a.service === "cloud") x.rule = a.rule; });
      r = W.mockGoogle;
    }
    else if (method === "platform.profile") r = mockPlat;
    else if (method === "ports.catalog") r = { ok: true, models: mdlCat };
    else if (method === "ports.progress") r = { ok: true, progress: qv("progress") === "1" ? { 8087: "524288 1048576 Qwen3-0.6B.litertlm" } : {} };
    else if (method === "ports.browse") r = /^https:\/\/huggingface\.co\//.test(String(a.url || "")) && String(a.url).indexOf("@") < 0 ? { ok: true, note: "opened Hugging Face" } : { ok: false, why: "only huggingface.co" };
    else if (method === "theme.current") r = mockTheme;
    else if (method === "wallpaper.colour") r = { ok: true, hex: "#6a4cff" };   /* J10: what Android 12+ would give */
    else if (method === "aurora" || method === "aurora.state") {
      var aop = method === "aurora.state" ? "state" : a.op, aa = a.args || {};
      if (!mockAu.enabled && ["power", "state", "models", "profile", "proposals", "ledger", "stop", "hush"].indexOf(aop) < 0) r = { ok: false, off: true, why: "Aurora is off. Turn her on in Core › Aurora." };
      else if (aop === "power") { mockAu.enabled = !!aa.on; if (!aa.on) mockAu.on = false; r = Object.assign({ ok: true }, mockAu); }
      else if (aop === "state") {
        if (qv("audl") === "1" && mockAu.models.voice) {
          mockAu.models.voice.ready = false; mockAu.models.voice.busy = true;
          mockAu.models.voice.progress = Math.round(((mockAu.models.voice.progress || 0.41) + 0.01) * 100) / 100;
        }
        r = Object.assign({ ok: true }, mockAu);
      }
      else if (aop === "start") { mockAu.on = true; r = { ok: true }; }
      else if (aop === "stop") { mockAu.on = false; r = { ok: true }; }
      else if (aop === "wake") { if (aa.on != null) mockAu.wake.on = aa.on; if (aa.high != null) mockAu.wake.high = aa.high; r = { ok: true }; }
      else if (aop === "proposals") r = { ok: true, proposals: [{ key: "endSilenceMs", value: 700, current: 900 }] };
      else r = { ok: true };
    }
    else if (method === "data.pub") { if (a.port === "prm.theme") { mockTheme = JSON.parse(a.v); r = { ok: true }; } else r = { ok: false, why: "Core's page publishes only the theme here" }; }
    else if (method === "mirror.index") r = { version: 1, sections: { pack: 1 } };
    else if (method === "knowledge.pack") r = { version: "test", cards: [{ id: "T-1", status: "proven", area: "meridian", kind: "note", title: "Core pack card", problem: "The pack was not on this page.", body: "# Core pack card\n- **Problem:** The pack was not on this page." }] };
    else if (method === "knowledge.learned") {
      var lk = a.kind || "", lall = mockLearned.filter(function (x) { return !lk || x.kind === lk; }), lo = Number(a.offset) || 0, ll = Number(a.limit) || 8;
      r = { ok: true, total: lall.length, rows: lall.slice(lo, lo + ll) };
    }
    else if (method === "knowledge.export") r = { ok: true, file: "Download/Meridian/meridian-learned.md", bytes: 48211 };
    else if (method === "knowledge.state") r = { ok: true, mind: { ok: true, card: 412, ctx: 30, skill: 13, outcomes: 905, retired: 17 }, trust: { OBSERVED: 61, SOURCE: 140, UNVERIFIED: 220, VERIFIED: 4 },
      look: { oldOutcomes: 120, freeShare: 0.04, cards: 425, failing: 3, oldRetired: 2 }, fixes: { ok: true, total: 57, byLang: { python: 31, bash: 14, c: 12 }, bySource: { generator: 40, diagnose: 17 } } };
    else if (method === "ports.state") r = { ok: true, ports: [
      { port: 8080, name: "main", role: "chat", owner: "chat", what: "Main model, seat 1: Chat's answers first, the Fixer's line 2.", keep: "demand", idle: 20, model: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", build: "moe", ctx: "8192", health: "UP", paused: false, ownMb: 2410, heldMb: 5630 },
      { port: 8081, name: "helper", role: "chat", owner: "chat", what: "Small helper: titles, routing, short answers.", keep: "demand", idle: 10, model: "Qwen3-1.7B-Q4_K_M.gguf", build: "cpu", ctx: "4096", health: "DOWN", paused: false },
      { port: 8084, name: "embedding", role: "embed", owner: "core", what: "The embedding model for Core's one search.", keep: "always", idle: 0, model: "embeddinggemma-300m-Q8_0.gguf", build: "cpu", ctx: "2048", health: "UP", paused: false, ownMb: 96, heldMb: 402 },
      { port: 8087, name: "litert", role: "chat", owner: "core", what: "LiteRT-LM: a small .litertlm model on the NPU, GPU or CPU, whichever loads it first", keep: "demand", idle: 3, model: "Qwen3-0.6B.litertlm", build: "litert", ctx: "4096", health: "DOWN", paused: false, pinned: true } ], freeMb: 6200, totalMb: 11240, answers: mockAnswers() };
    else if (method === "ports.start") r = { ok: true, id: "boot-" + a.port + "-1", note: "Core starts " + a.port + " if it fits in RAM" };
    else if (method === "turbo") { mockTurbo.id = "turbo-" + (++mockTurbo.n); mockTurbo.job = a.job || ""; if (!a.job) mockTurbo.on = !!a.on; r = { ok: true, id: mockTurbo.id }; }
    else if (method === "ports.result" && String(a.id).indexOf("turbo-") === 0) r = mockTurbo.job === "state" ? { state: "done", kind: "turbo", text: mockTurbo.on ? "on 8080" : "off" }
      : { state: "done", kind: "turbo", text: mockTurbo.on ? "Turbo is on. Port 8080: 4 threads on cores 6-9, all layers on the GPU, context 32768 (was 4 threads, cores 6-9, 40 GPU layers, context 8192). Port 8080 answered again after 74 s." : "Turbo is off: port 8080 runs with its own preset again." };
    else if (method === "ports.result") r = { ok: true, state: "waiting" };
    else if (method === "tlm.phone") r = mockTlm();
    else if (method === "mode.state") r = { ok: true, out: mockMeridianMode ? "ACTIVE\n" : "OFF\n" };
    else if (method === "family.look") { if (a && a.lights) mockLights = a.lights; r = { ok: true, lights: mockLights || "on" }; }
    else if (method === "mode.auto") { if (a && "on" in a) mockModeAuto = !!a.on; r = { ok: true, on: !!mockModeAuto, last: "" }; }
    else if (method === "mode.list") r = { ok: true, apps: [{ pkg: "com.whatsapp", label: "WhatsApp" }] };
    else if (method === "mode.apply") { mockMeridianMode = true; r = { ok: true, out: "ACTIVE\n" }; }
    else if (method === "mode.restore") { mockMeridianMode = false; r = { ok: true, out: "OFF\n" }; }
    else if (method === "elev.state") r = qv("level") === "app" ? { ok: true, state: -1, paired: false, usb: false, endpoint: "", mode: "shell", words: "not paired" } : { ok: true, state: 2, paired: true, usb: false, endpoint: "192.168.1.20:37099", mode: "shell", words: "running: Core reads with shell rights" };
    else if (method === "elev.reconnect") r = { ok: true };
    else if (method === "elev.usb") r = { ok: true, note: "connecting over adb tcpip 5555: if the phone asks \"Allow USB debugging?\", tick Always allow and confirm" };
    else if (method === "playbooks.state") r = { ok: true, playbooks: mockPb.map(function (p) { return { id: p[0], title: p[1], trust: p[2] }; }) };
    else if (method === "playbooks.check") r = { ok: true, note: "sent to Parallel" };
    else if (method === "selftest.state") r = Object.assign({ ok: true }, mockSelfTest);
    else if (method === "selftest.stop") {
      var wasRunning = !!mockSelfTest.running;
      mockSelfTest.running = false;
      mockSelfTest.stopping = false;
      if (wasRunning) { mockSelfTest.result = "STOPPED"; mockSelfTest.summary = "Self-Test (" + (mockSelfTest.size || "quick") + ")\nResult: STOPPED at user request"; mockSelfTest.hasReport = true; mockSelfTest.reportAt = Date.now(); }
      r = Object.assign({ ok: true, stopped: wasRunning }, mockSelfTest);
    }
    else r = { ok: false, why: "not connected" };
    return JSON.stringify(r);
  }
  /* the model folder and each port's own preset, as models.sh and change.sh would answer (undo keeps each version) */
  var mdl = { files: [{ name: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", size: 9120000000 }, { name: "Qwen3-0.6B.litertlm", size: 613722264 }, { name: "embeddinggemma-300m-Q8_0.gguf", size: 333590944 }, { name: "old-test.gguf", size: 400000000 }, { name: "gpt-oss-20b-Q4_K_M.gguf", size: 11624000000 }, { name: "Qwen3.6-35B-A3B-Q4_K_M.gguf", size: 22130000000 }],
    compared: { "8080": [{ name: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", writes: 15.3, reads: 61, disk: 9, own: 4100, end: "right" }, { name: "gpt-oss-20b-Q4_K_M.gguf", writes: 8.7, reads: 40, disk: 88, own: 4300, end: "right" }, { name: "Qwen3.6-35B-A3B-Q4_K_M.gguf", writes: 5.4, reads: 31, disk: 210, own: 4300, end: "right" }] },
    parts: [], trash: [],
    presets: { "8080": ["MiniCPM5-15B-A2.5B-Q4_K_M.gguf"], "8081": ["Qwen3.5-0.8B-Q4_K_M.gguf"], "8084": ["embeddinggemma-300m-Q8_0.gguf"], "8087": ["Qwen3-0.6B.litertlm"] },
    shipped: { "8080": "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", "8081": "Qwen3.5-0.8B-Q4_K_M.gguf", "8084": "embeddinggemma-300m-Q8_0.gguf", "8087": "Qwen3-0.6B.litertlm" } };
  function mdlState() {
    var pr = {};
    Object.keys(mdl.presets).forEach(function (k) { var h = mdl.presets[k]; pr[k] = { model: h[h.length - 1], ctx: "4096", undo: h.length - 1 }; });
    return { ok: true, files: mdl.files.map(function (f) {
      var u = []; Object.keys(pr).forEach(function (k) { if (pr[k].model === f.name) u.push(Number(k)); });
      return { name: f.name, size: f.size, users: u };
    }), parts: mdl.parts, trash: mdl.trash, presets: pr, compared: mdl.compared, progress: {} };
  }
  function mdlSet(port, name) {
    var h = mdl.presets[String(port)]; if (!h) return { ok: false, why: "NOPORT " + port };
    var lit = /\.litertlm$/.test(name), want = port === 8087;
    if (lit !== want) return { ok: false, why: "BADPRESET MODEL" };
    if (!mdl.files.some(function (f) { return f.name === name; })) return { ok: false, why: "MISSING " + name };
    if (h[h.length - 1] !== name) h.push(name);
    return { ok: true, note: "OK " + port + " MODEL " + name };
  }
  var mdlCat = [
    { id: "gemma-4-e2b-litert", title: "Gemma 4 E2B (LiteRT-LM)", name: "gemma-4-E2B-it.litertlm", size: 2481831936, kind: "litertlm", role: "chat", licence: "Apache-2.0", why: "The best LiteRT pick for the 8087 port." },
    { id: "qwen3-0.6b-litert", title: "Qwen3 0.6B (LiteRT-LM)", name: "Qwen3-0.6B.litertlm", size: 613722264, kind: "litertlm", role: "chat", licence: "Apache-2.0", why: "The port's shipped default." },
    { id: "qwen3.5-4b", title: "Qwen3.5 4B Q4_K_M", name: "Qwen3.5-4B-Q4_K_M.gguf", size: 2740937888, kind: "gguf", role: "chat", licence: "Apache-2.0", why: "The strongest small all-rounder." },
    { id: "qwen3-embedding-0.6b", title: "Qwen3 Embedding 0.6B Q8_0", name: "Qwen3-Embedding-0.6B-Q8_0.gguf", size: 639150592, kind: "gguf", role: "embedding", licence: "Apache-2.0", why: "Core's search embeddings." }];

  function start(method, argsJson, cb) {
    if (method === "ports.state" || method === "knowledge.pack" || method === "knowledge.state" || method === "playbooks.state" || method === "aurora.state" || method === "roster") { var state = call(method, argsJson); if (typeof W[cb] === "function") W[cb](state); return String(++seq); }
    var a = {}; try { a = JSON.parse(argsJson || "{}") || {}; } catch (e) { a = {}; }
    var id = a.id || method;
    busy[id] = { since: Date.now(), by: "mock", step: "running" };
    var n = ++seq;
    setTimeout(function () {
      delete busy[id];
      var r;
      if (method === "elev.state" || method === "gov.state" || method === "board.state" || /^(mode|online|heat)\./.test(method)) r = JSON.parse(call(method, argsJson));
      else if (method === "health.state") r = health();
      else if (method === "health.evidence") r = JSON.parse(call(method, argsJson));
      /* ?termux=refuses: Termux as it comes, refusing commands from apps (MeridianSetup.connectionCheck's answer then) */
      /* ?termux=installed: Termux and Termux:API installed and linked; the connection check answers connected */
      else if (method === "termux.connect" && qv("termux") === "installed") r = { ok: true, connected: true };
      else if (method === "termux.connect" && qv("termux") === "refuses") r = { ok: false, connected: false, external: true, why: "Termux refuses commands from other apps until it is linked once. Tap Connect Termux: Core copies the line and opens Termux; tap, Paste, Enter, and Termux brings you back.", copy: TERMUX_LINE };
      else if (method === "health.repair" && String(a.id).indexOf("index:") === 0) r = { ok: true, outcome: "UNRESOLVED", note: "building the index for embeddinggemma-300M-Q8_0.gguf" };
      else if (method === "health.repair") {
        last[a.id] = { at: Date.now(), by: "mock", ok: true, outcome: "PASS", req: method, note: "sample repair" };
        r = { ok: true, outcome: "PASS", note: "sample repair" };
      } else if (method === "care.run") r = { ok: true, outcome: "PASS", note: "sample upkeep" };
      else if (method === "learn.run") r = { ok: true, outcome: "UNRESOLVED", why: "no cards in the mock" };
      else if (method === "setup.run" || method === "setup.mobile") r = { ok: true, outcome: "PASS", note: "sample setup" };
      else if (method === "setup.tools" || method === "setup.all") { mockTools = true; r = { ok: true }; }
      else if (method === "setup.removeOld") r = JSON.parse(call(method, argsJson));
      else if (method === "setup.check") r = mockSetup();
      else if (method === "platform.rebuild" || method === "platform.ensure") { mockPlat.at = Date.now(); r = mockPlat; }
      else if (method === "ports.deep") r = { ok: true, ports: [{ port: 8080, health: "UP", pid: 12345, ctx: 8192, anonMb: 2310, fileMb: 8900, model: "MiniCPM5-15B-A2.5B-Q4_K_M.gguf", foreign: false }, { port: 8081, health: "DOWN", pid: -1, ctx: 0, anonMb: 0, fileMb: 0, model: "", foreign: false }, { port: 8084, health: "UP", pid: 12399, ctx: 2048, anonMb: 380, fileMb: 330, model: "embeddinggemma-300m-Q8_0.gguf", foreign: false }] };
      else if (method === "ports.stop") r = { ok: true, note: "stop sent to " + a.port };
      else if (method === "ports.fetch") r = { ok: true, note: "Qwen3-0.6B.litertlm already here" };
      else if (method === "ports.models") r = mdlState();
      else if (method === "ports.change") r = mdlSet(Number(a.port), String(a.value));
      else if (method === "ports.undo") { var uh = mdl.presets[String(a.port)]; if (uh && uh.length > 1) { uh.pop(); r = { ok: true, note: "UNDONE " + a.port }; } else r = { ok: true, note: "NOTHING " + a.port }; }
      else if (method === "ports.compare") r = { ok: true, note: "Fastest on this phone: MiniCPM5-15B-A2.5B-Q4_K_M, 15.3 tokens a second. The numbers of all stand under Change model" };
      else if (method === "ports.cores") r = { ok: true, note: "Port " + a.port + " now uses cores 5-9: 15.3 tokens a second, the fastest measured on this phone" };
      else if (method === "ports.shipped") { var sh = mdl.presets[String(a.port)]; if (sh[sh.length - 1] !== mdl.shipped[String(a.port)]) sh.push(mdl.shipped[String(a.port)]); r = { ok: true, note: "SHIPPED " + a.port }; }
      else if (method === "ports.get") {
        var ce = a.id ? mdlCat.filter(function (x) { return x.id === a.id; })[0] : null, gn = ce ? ce.name : String(a.link || "").replace(/[?#].*$/, "").split("/").pop();
        if (!ce && !/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/(resolve|blob)\/[^/]+\/.+\.(gguf|litertlm)$/.test(String(a.link || ""))) r = { ok: false, why: "not a link to one file on huggingface.co (…/resolve/… or …/blob/…)" };
        else { if (!mdl.files.some(function (f) { return f.name === gn; })) mdl.files.push({ name: gn, size: ce ? ce.size : 1000000000 }); var gs = mdlSet(Number(a.port), gn); r = gs.ok ? { ok: true, note: "OK " + gn + " · now " + a.port + "'s model; Core starts it" + (Number(a.port) === 8084 ? " · the search index is being built again" : "") } : { ok: false, why: "downloaded, but not set: " + gs.why }; }
      }
      else if (method === "ports.fit") {
        if (a.op === "off") mockFit = false; else if (a.op === "on") mockFit = true;
        r = { ok: true, on: mockFit, note: mockFit ? "Fit is on: a start checks the model fits in RAM" : "Fit is off: a start does not check RAM" };
      }
      else if (method === "ports.files") {
        var fi = mdl.files.map(function (f) { return f.name; }).indexOf(a.name), ti = mdl.trash.map(function (f) { return f.name; }).indexOf(a.name), st = mdlState();
        if (a.op === "trash") { var fu = st.files.filter(function (f) { return f.name === a.name; })[0]; if (!fu) r = { ok: false, why: "NOFILE " + a.name }; else if (fu.users.length) r = { ok: false, why: "INUSE " + a.name + " " + fu.users.join(",") }; else { mdl.trash.push(mdl.files.splice(fi, 1)[0]); r = { ok: true, note: "TRASHED " + a.name }; } }
        else if (a.op === "restore") { if (ti < 0) r = { ok: false, why: "NOFILE " + a.name }; else { mdl.files.push(mdl.trash.splice(ti, 1)[0]); r = { ok: true, note: "RESTORED " + a.name }; } }
        else if (a.op === "empty") { r = { ok: true, note: "EMPTIED " + mdl.trash.length }; mdl.trash = []; }
        else r = { ok: true, note: "CANCELLED " + a.name };
      }
      else if (method === "search.state") r = { ok: true, port: 8086, ready: false, rows: 3553, model: "Qwen3-Embedding-0.6B-Q8_0.gguf", embedding_model: "embeddinggemma-300M-Q8_0.gguf", rebuilding: false,
        build: { running: false, done: 412, total: 3553, model: "embeddinggemma-300M-Q8_0.gguf", problem: "The build stopped at 412 of 3553 cards.", fix: "resume" }, log: ["INDEXED 400 / 3553", "INDEXED 412 / 3553", "Incomplete: 412 / 3553"] };
      else if (method === "elev.pairStart") r = { ok: true };
      else if (method === "selftest.start") {
        if (mockSelfTest.running) r = Object.assign({ ok: true, started: false, alreadyRunning: true }, mockSelfTest);
        else {
          mockSelfTest.running = true;
          mockSelfTest.size = a.size === "full" ? "full" : "quick";
          mockSelfTest.scope = String(a.scope || "");
          mockSelfTest.startedAt = Date.now();
          r = Object.assign({ ok: true, started: true, alreadyRunning: false }, mockSelfTest);
        }
      }
      else r = { ok: false, why: "not connected" };
      if (typeof W[cb] === "function") W[cb](JSON.stringify(r));
    }, 350);
    return String(n);
  }
  W.MeridianCore = { call: call, start: start };
})(window);
