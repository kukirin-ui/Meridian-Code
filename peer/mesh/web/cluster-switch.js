/* Meridian cluster switch. One small pill on the screen; tap it to see the cluster, edit its phones and turn it on or off.
   Used by Meridian Chat (Parallel keeps a copy of this file but does not load it). Needs the Termux link the app already has
   (MeridianPhone.writeFile / readFile). Nothing runs in the background: state is read when the sheet opens and after a press.

   Any phones: the person lists them (name, IPv4 host, port, free role, which suite apps that phone runs) and picks the master,
   the phone whose Termux runs the fabric daemon. No phone model is special: the name is only a label the person types.
     ~/.meridian/nodes.json  {"version":1,"master":"id","nodes":[{"id","name","host","port","role","apps":[...]}]}  (this sheet)
     ~/.meridian/nodes.txt   "id host port" lines, the format meridian_fabric already reads (written from nodes.json)
   If nodes.json is missing and nodes.txt exists, nodes.txt is imported (the master then has to be picked).
   ON/OFF writes the word to ~/.meridian/power.req; the daemon applies it and writes ~/.meridian/fabric.state (read back here,
   with its heartbeat checked so an old file from a stopped daemon does not count as an answer).
   Fail-safe: ON is refused (nothing written) with an empty or invalid list, no master, or no live fabric. A phone that is down
   shows as down (DEGRADED). Nothing here touches Chat's chats, models or settings: the local suite works the same, on or off.
   route(job) says which listed phone would take a job by its role and declared apps, or that this phone does it itself.
   It does not send the job: the cross-phone transport is not wired in the apps yet. */
(function () {
  "use strict";
  if (window.MeridianClusterSwitch) return;
  var DIR = "$HOME/.meridian", REQ = DIR + "/power.req", STATE = DIR + "/fabric.state",
      NODES_JSON = DIR + "/nodes.json", NODES_TXT = DIR + "/nodes.txt",
      KEYS = DIR + "/keys.env", CLOUD = DIR + "/cloud.json",
      KEYVAR = { groq: "GROQ_API_KEY", openai: "OPENAI_API_KEY" },
      KEYALL = { groq: "GROQ_API_KEY", openai: "OPENAI_API_KEY", brave: "BRAVE_API_KEY" };   /* no Gemini; brave = web search only */
  var STALE_MS = 15000, MAX_NODES = 64;
  var APP_IDS = ["core", "chat", "gaming", "parallel", "nullcloud"],
      APP_NAME = { core: "Core", chat: "Chat", gaming: "Gaming", parallel: "Parallel", nullcloud: "NullCloud" },
      ROLE_HINTS = ["chat", "parallel", "data", "gaming"],
      ROLE_APP = { chat: "chat", parallel: "parallel", data: "nullcloud", nullcloud: "nullcloud", podaci: "nullcloud", gaming: "gaming", core: "core" };
  var T = {
    en: { pill: "Cluster", title: "Meridian cluster", on: "Turn ON", off: "Turn OFF", refresh: "Refresh", close: "Close",
          reading: "Reading the cluster state…", sent: "Request sent. Waiting for the fabric on the master phone…",
          stOn: "ON", stOff: "OFF", stUnknown: "Unknown", mesh: "Mesh", nodes: "Phones up",
          noTermux: "Termux is not linked. Open Termux once, then try again.",
          noDaemon: "No answer from the fabric. It runs in Termux on the master phone (fabric/meridian_fabric); this sheet reads it from this phone's Termux, so open it on the master or share its Termux home.",
          stale: "The fabric is not running: its last state is {s} s old. Start it on the master phone.",
          noDaemonOn: "Nothing switched on: the fabric is not answering. Start it on the master phone, then turn ON again. Chat and the other apps keep working on this phone.",
          timeout: "No confirmation from the fabric in 9 s. Chat and the other apps keep working on this phone; tap Refresh to check again.",
          offSaved: "OFF is saved in power.req. The fabric is not answering; it applies OFF when it starts.",
          busy: "Termux is busy with another command. Try again in a moment.",
          offHint: "OFF stops the cluster work on all listed phones. The phones stay listed, so ON brings it back. This phone's apps work either way.",
          states: { IDLE: "idle", FULL_MESH: "all listed phones answering", DEGRADED: "a phone is not answering" },
          confirmOff: "Turn the whole cluster off? Work on the other listed phones stops. This phone's apps keep working.",
          phones: "Phones", phonesTitle: "Cluster phones", add: "Add phone", edit: "Edit", remove: "Remove", master: "Master", makeMaster: "Make master",
          name: "Name (any label, e.g. Phone 2)", host: "IPv4 address (e.g. 192.168.1.20)", port: "Port", role: "Role (free text: chat, parallel, data…)",
          apps: "Suite apps on that phone", cancel: "Cancel", none2: "No phones yet. Add the phones you want in the cluster and pick the master.",
          emptyList: "Nothing switched on: the phone list is empty. Add your phones under Phones and pick the master.",
          noMaster: "Nothing switched on: no master is picked. Under Phones, tap Make master on the phone that runs the fabric.",
          badList: "Nothing switched on: fix the phone list first ({e}).",
          badName: "Give the phone a name (1 to 40 characters).", badHost: "The host must be an IPv4 address like 192.168.1.20 (the fabric probes IPv4 only).",
          badPort: "The port must be a number from 1 to 65535.", badRole: "The role can be up to 32 characters on one line.",
          dupHost: "Another phone already uses {h}.", tooMany: "At most 64 phones.",
          imported: "Imported {n} phone(s) from nodes.txt. Pick the master.", skipped: "{n} line(s) in nodes.txt were not valid and were left out.",
          savedNodes: "Saved: nodes.json and nodes.txt (the fabric re-reads it within 2 s).", removeQ: "Remove {n} from the cluster?",
          noList: "The fabric reports 0 phones: it has not read nodes.txt yet. Tap Refresh in a moment.",
          down: "Not answering: {n}.", unchecked: "not checked yet", up: "up", downW: "down", here: "this phone", nobody: "nobody",
          plan: "Who takes what", planNote: "Chat does not send jobs to other phones yet; this is the configured routing.",
          models: "Online models", back: "Back", save: "Save", clear: "Remove key", primary: "Main provider (serves all apps)",
          backup: "Backup provider (optional)", none: "None", keyHere: "API key", braveLabel: "Brave Search key (web search for the online model)", keySaved: "key saved", keyMissing: "no key",
          keyKeep: "Leave empty to keep the saved key.", saved: "Saved. The master phone uses it from the next request.",
          keyBad: "That does not look like an API key (letters, digits, - _ . only, 16 to 200 characters).",
          same: "The backup must be a different provider than the main one.",
          backupHint: "The backup is used only with its own key, and only when a phone is down, the task is too hard for the main model, or the main key fails.",
          keyNote: "Keys are stored in plain text inside this phone's Termux private storage (~/.meridian/keys.env) and are not sent to the other phones by this sheet." }
  };
  var last = null, el = null, nodesCache = null, editing = null;

  function tr() { return T.en; }
  function fmt(s, o) { return String(s).replace(/\{(\w)\}/g, function (m, k) { return o && o[k] != null ? o[k] : m; }); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function phone() { return window.MeridianPhone || null; }

  /* ---- Termux file access (same calls the apps already use) */
  function stripExit(raw) { return String(raw == null ? "" : raw).replace(/\n?exit -?\d+\s*$/, ""); }
  function problem(raw) {
    var r = String(raw || "");
    if (/not installed|permission|setup/i.test(r)) return tr().noTermux;
    if (/busy|already running/i.test(r)) return tr().busy;
    return "";
  }
  /* {state, stale, age} or {err}. A state whose heartbeat is older than 15 s is from a daemon that stopped. */
  function readState() {
    var p = phone();
    if (!p || !p.readFile) return { err: tr().noTermux };
    var raw;
    try { raw = String(p.readFile(STATE)); } catch (e) { return { err: String(e && e.message || e) }; }
    var bad = problem(raw);
    if (bad) return { err: bad };
    var txt = stripExit(raw).trim();
    if (!txt || /No such file|cannot open|exit 1/i.test(raw)) return { err: tr().noDaemon };
    var st; try { st = JSON.parse(txt); } catch (e) { return { err: tr().noDaemon }; }
    if (!st || typeof st !== "object") return { err: tr().noDaemon };
    var hb = Number(st.heartbeat_ms) || 0, age = hb ? Date.now() - hb : 0;
    return { state: st, stale: !!hb && age > STALE_MS, age: Math.round(age / 1000) };
  }
  function writeReq(word) {
    var p = phone();
    if (!p || !p.writeFile) return tr().noTermux;
    var raw;
    try { raw = String(p.writeFile(REQ, word + "\n")); } catch (e) { return String(e && e.message || e); }
    var bad = problem(raw);
    if (bad) return bad;
    if (/exit [1-9]/.test(raw)) return raw.split("\n")[0] || tr().noDaemon;
    return "";
  }

  /* ---- phones: nodes.json (this sheet) → nodes.txt (the fabric) */
  function fold(s) {
    s = String(s || "").toLowerCase().replace(/[čć]/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "d");
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s;
  }
  function slug(name, taken) {
    var b = fold(name).replace(/[^a-z0-9_-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "phone", id = b, n = 2;
    while (taken.indexOf(id) >= 0) id = b.slice(0, 20) + "-" + (n++);
    return id;
  }
  function validIp(h) { return /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(String(h || "")); }
  function cleanLine(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
  /* one phone → "" or the problem */
  function checkNode(n, all) {
    var t = tr();
    if (!n.name || n.name.length > 40) return t.badName;
    if (!validIp(n.host)) return t.badHost;
    if (!(n.port >= 1 && n.port <= 65535 && Math.floor(n.port) === n.port)) return t.badPort;
    if (String(n.role || "").length > 32) return t.badRole;
    for (var i = 0; i < all.length; i++) if (all[i] !== n && all[i].id !== n.id && all[i].host === n.host && Number(all[i].port) === Number(n.port)) return fmt(t.dupHost, { h: n.host + ":" + n.port });
    return "";
  }
  function normNode(o, taken) {
    var name = cleanLine(o && o.name, 40), apps = [];
    ((o && o.apps) || []).forEach(function (a) { a = String(a).toLowerCase(); if (APP_IDS.indexOf(a) >= 0 && apps.indexOf(a) < 0) apps.push(a); });
    var id = String(o && o.id || "");
    if (!/^[a-z0-9_-]{1,32}$/.test(id) || taken.indexOf(id) >= 0) id = slug(name || id, taken);
    return { id: id, name: name, host: cleanLine(o && o.host, 15), port: Number(o && o.port) || 0, role: cleanLine(o && o.role, 32), apps: apps };
  }
  function readText(path) {
    var p = phone();
    if (!p || !p.readFile) return { err: tr().noTermux };
    var raw;
    try { raw = String(p.readFile(path)); } catch (e) { return { err: String(e && e.message || e) }; }
    var bad = problem(raw);
    if (bad) return { err: bad };
    /* a missing file: the bridge answers "Not a file" + exit 1 (older builds: No such file) */
    if (/No such file|cannot open|^\s*Not a file/i.test(raw) || /\nexit [1-9]\d*\s*$/.test(raw)) return { text: "" };
    return { text: stripExit(raw) };
  }
  /* {version, master, nodes, note} or {err}. Imports nodes.txt when nodes.json is missing; never invents a phone. */
  function loadNodes() {
    var t = tr(), j = readText(NODES_JSON);
    if (j.err) return { err: j.err };
    var cfg = { version: 1, master: "", nodes: [], note: "" }, taken = [];
    if (j.text.trim()) {
      var o = null; try { o = JSON.parse(j.text); } catch (e) {}
      if (o && Array.isArray(o.nodes)) {
        o.nodes.slice(0, MAX_NODES).forEach(function (x) { var n = normNode(x, taken); taken.push(n.id); cfg.nodes.push(n); });
        cfg.master = taken.indexOf(String(o.master || "")) >= 0 ? String(o.master) : "";
        nodesCache = cfg; return cfg;
      }
    }
    var x = readText(NODES_TXT);
    if (x.err) return { err: x.err };
    var bad = 0;
    x.text.split("\n").forEach(function (l) {
      l = l.trim(); if (!l || l.charAt(0) === "#") return;
      var w = l.split(/\s+/), n = normNode({ id: w[0], name: w[0], host: w[1], port: Number(w[2]) }, taken);
      if (w.length < 3 || checkNode(n, cfg.nodes) || cfg.nodes.length >= MAX_NODES) { bad++; return; }
      taken.push(n.id); cfg.nodes.push(n);
    });
    if (cfg.nodes.length) cfg.note = fmt(t.imported, { n: cfg.nodes.length }) + (bad ? " " + fmt(t.skipped, { n: bad }) : "");
    else if (bad) cfg.note = fmt(t.skipped, { n: bad });
    nodesCache = cfg; return cfg;
  }
  /* "" when the list can run the cluster, else why not */
  function listProblem(cfg) {
    var t = tr();
    if (!cfg.nodes.length) return t.emptyList;
    for (var i = 0; i < cfg.nodes.length; i++) { var e = checkNode(cfg.nodes[i], cfg.nodes); if (e) return fmt(t.badList, { e: cfg.nodes[i].name + ": " + e }); }
    if (!cfg.master || !cfg.nodes.some(function (n) { return n.id === cfg.master; })) return t.noMaster;
    return "";
  }
  function writeText(path, text) {
    var p = phone(), raw;
    if (!p || !p.writeFile) return tr().noTermux;
    try { if (p.makeDir) p.makeDir(DIR); } catch (e) {}
    try { raw = String(p.writeFile(path, text)); } catch (e) { return String(e && e.message || e); }
    var bad = problem(raw);
    if (bad) return bad;
    if (/exit [1-9]/.test(raw)) return raw.split("\n")[0] || tr().noTermux;
    return "";
  }
  function txtFor(cfg) {
    return cfg.nodes.filter(function (n) { return !checkNode(n, cfg.nodes); }).map(function (n) { return n.id + " " + n.host + " " + n.port; }).join("\n") + (cfg.nodes.length ? "\n" : "");
  }
  /* writes nodes.json, then nodes.txt; "" or the error (nodes.txt is not touched when nodes.json fails) */
  function saveNodes(cfg) {
    var body = { version: 1, master: cfg.master || "", nodes: cfg.nodes.map(function (n) { return { id: n.id, name: n.name, host: n.host, port: n.port, role: n.role || "", apps: n.apps || [] }; }) };
    var e = writeText(NODES_JSON, JSON.stringify(body, null, 1) + "\n");
    if (e) return e;
    e = writeText(NODES_TXT, txtFor(cfg));
    if (!e) nodesCache = cfg;
    return e;
  }
  function nameOf(id) { var c = nodesCache; if (c) for (var i = 0; i < c.nodes.length; i++) if (c.nodes[i].id === id) return c.nodes[i].name; return id; }
  function live(s) { return !!(s && !s.stale && s.state && s.state.power === "on"); }
  /* "up" | "down" | "unknown" for one listed phone, from the last fresh fabric state */
  function nodeUp(id, r) {
    if (!live(r) || !r.state.nodes || !(id in r.state.nodes)) return "unknown";
    return r.state.nodes[id] ? "up" : "down";
  }
  /* which listed phone would take a job ("chat", "parallel", "data"/"nullcloud", "gaming" or any role the person typed).
     A role match comes before a declared-app match; a phone that is down is skipped; with no live phone the answer is
     this phone (when that app is installed here) or nobody. It decides only; nothing is sent. */
  function route(job, opt) {
    opt = opt || {};
    var cfg = opt.cfg || nodesCache || loadNodes(), r = opt.state || readStateSafe();
    var j = fold(cleanLine(job, 32)), appId = ROLE_APP[j] || (APP_IDS.indexOf(j) >= 0 ? j : "");
    if (cfg.err) return { where: "local", why: cfg.err, app: appId };
    var byRole = [], byApp = [];
    cfg.nodes.forEach(function (n) {
      var role = fold(n.role);
      if (role && (role === j || (appId && ROLE_APP[role] === appId))) byRole.push(n);
      else if (appId && (n.apps || []).indexOf(appId) >= 0) byApp.push(n);
    });
    var all = byRole.concat(byApp), downs = [];
    for (var i = 0; i < all.length; i++) {
      var u = nodeUp(all[i].id, r);
      if (u === "up") return { where: "node", node: all[i], up: "up", app: appId };
      if (u === "down") downs.push(all[i]);
    }
    var unk = all.filter(function (n) { return downs.indexOf(n) < 0; });
    var hereOk = false; try { hereOk = !!(appId && MeridianPage.need("shell.roster") && MeridianPage.need("shell.roster").has(appId)); } catch (e) {}
    return { where: hereOk ? "local" : "none", candidates: unk, down: downs, app: appId, live: live(r) };
  }
  function readStateSafe() { try { return readState(); } catch (e) { return { err: String(e) }; } }
  /* plain lines for the sheet and for Chat ("family: cluster") */
  function planLines(cfg, r) {
    var t = tr();
    if (!cfg || cfg.err || !cfg.nodes.length) return [];
    return ["chat", "parallel", "data", "gaming"].map(function (job) {
      var x = route(job, { cfg: cfg, state: r }), label = job === "data" ? "data (NullCloud)" : job;
      if (x.where === "node") return label + " → " + x.node.name + " (" + t.up + ")";
      var parts = [];
      if (x.candidates && x.candidates.length) parts.push(x.candidates.map(function (n) { return n.name + " (" + t.unchecked + ")"; }).join(", "));
      if (x.down && x.down.length) parts.push(x.down.map(function (n) { return n.name + " (" + t.downW + ")"; }).join(", "));
      return label + " → " + (parts.length ? parts.join(", ") + "; " : "") + (x.where === "local" ? t.here : t.nobody);
    });
  }
  function planText() {
    var t = tr(), cfg = loadNodes();
    if (cfg.err) return cfg.err;
    if (!cfg.nodes.length) return t.emptyList.replace(/^[^:]*:\s*/, "");
    var r = readStateSafe(), head = t.title + ": " + (r.err ? t.stUnknown + " — " + r.err : r.stale ? fmt(t.stale, { s: r.age }) : (r.state.power === "on" ? t.stOn : t.stOff));
    return head + "\n" + cfg.nodes.map(function (n) {
      return "- " + n.name + (n.id === cfg.master ? " · " + t.master : "") + " · " + n.host + ":" + n.port + (n.role ? " · " + n.role : "") + ((n.apps || []).length ? " · " + n.apps.map(function (a) { return APP_NAME[a]; }).join("/") : "") + " · " + ({ up: t.up, down: t.downW, unknown: t.unchecked })[nodeUp(n.id, r)];
    }).join("\n") + "\n\n" + t.plan + ":\n" + planLines(cfg, r).map(function (l) { return "- " + l; }).join("\n") + "\n\n" + t.planNote;
  }

  /* ---- key box: ~/.meridian/keys.env (KEY=VALUE lines) and ~/.meridian/cloud.json {"primary","secondary"} */
  function rawRead(path) {
    var p = phone();
    if (!p || !p.readFile) return { err: tr().noTermux };
    var raw;
    try { raw = String(p.readFile(path)); } catch (e) { return { err: String(e && e.message || e) }; }
    var bad = problem(raw);
    if (bad) return { err: bad };
    if (/No such file|cannot open/i.test(raw)) return { text: "" };
    return { text: stripExit(raw) };
  }
  function rawWrite(path, text) {
    var p = phone(), raw;
    if (!p || !p.writeFile) return tr().noTermux;
    try { raw = String(p.writeFile(path, text)); } catch (e) { return String(e && e.message || e); }
    var bad = problem(raw);
    if (bad) return bad;
    if (/exit [1-9]/.test(raw)) return raw.split("\n")[0] || tr().noTermux;
    return "";
  }
  function parseEnv(text) {
    var out = {};
    String(text || "").split("\n").forEach(function (l) {
      var i = l.indexOf("=");
      if (i > 0 && l.charAt(0) !== "#") out[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    });
    return out;
  }
  function validKey(k) { return /^[A-Za-z0-9_.\-]{16,200}$/.test(k); }
  /* returns {err} or {ok:true}. newKeys: {groq:"..."|"", openai:"..."|"", brave:"..."|""}; "" keeps the saved key. */
  function saveModels(primary, secondary, newKeys, clearProv) {
    var t = tr();
    if (!KEYVAR[primary] || (secondary && !KEYVAR[secondary])) return { err: t.keyBad };
    if (secondary && secondary === primary) return { err: t.same };
    var k;
    for (k in newKeys) if (newKeys[k] && !validKey(newKeys[k])) return { err: t.keyBad };
    var r = rawRead(KEYS);
    if (r.err) return { err: r.err };
    var env = parseEnv(r.text);
    for (k in newKeys) if (newKeys[k] && KEYALL[k]) env[KEYALL[k]] = newKeys[k];
    if (clearProv && KEYALL[clearProv]) delete env[KEYALL[clearProv]];
    var body = Object.keys(env).map(function (n) { return n + "=" + env[n]; }).join("\n") + (Object.keys(env).length ? "\n" : "");
    var e = rawWrite(KEYS, body);
    if (e) return { err: e };
    e = rawWrite(CLOUD, JSON.stringify({ primary: primary, secondary: secondary || "" }) + "\n");
    return e ? { err: e } : { ok: true };
  }
  function modelState() {
    var c = rawRead(CLOUD), k = rawRead(KEYS);
    if (c.err || k.err) return { err: c.err || k.err };
    var cj = {}; try { cj = JSON.parse(c.text || "{}"); } catch (e) {}
    var env = parseEnv(k.text);
    return { primary: KEYVAR[cj.primary] ? cj.primary : "groq", secondary: KEYVAR[cj.secondary] && cj.secondary !== cj.primary ? cj.secondary : "",
             has: { groq: !!env.GROQ_API_KEY, openai: !!env.OPENAI_API_KEY, brave: !!env.BRAVE_API_KEY } };
  }
  function modelsView(msg) {
    var t = tr(), m = modelState();
    if (m.err) { el.innerHTML = '<div class="mcs-sheet"><b>' + esc(t.models) + '</b><p class="mcs-err">' + esc(m.err) + '</p><div class="mcs-row"><button type="button" class="mcs-btn" data-a="back">' + esc(t.back) + "</button></div></div>"; return; }
    function sel(id, val, withNone) {
      return '<select id="' + id + '" class="mcs-in">' + (withNone ? '<option value="">' + esc(t.none) + "</option>" : "") +
        ["groq", "openai"].map(function (n) { return '<option value="' + n + '"' + (n === val ? " selected" : "") + ">" + n + "</option>"; }).join("") + "</select>";
    }
    function tag(n) { return '<span class="mcs-tag">' + n + ": " + esc(m.has[n] ? t.keySaved : t.keyMissing) + "</span>"; }
    el.innerHTML = '<div class="mcs-sheet" role="dialog" aria-label="' + esc(t.models) + '"><b>' + esc(t.models) + "</b>" +
      "<label>" + esc(t.primary) + "</label>" + sel("mcs-pri", m.primary, false) +
      '<input id="mcs-kp" class="mcs-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(t.keyHere) + '">' +
      "<label>" + esc(t.backup) + "</label>" + sel("mcs-sec", m.secondary, true) +
      '<input id="mcs-ks" class="mcs-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(t.keyHere) + '">' +
      '<label>' + esc(t.braveLabel) + '</label><input id="mcs-kb" class="mcs-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(t.keyHere) + '">' +
      "<p>" + tag("groq") + " &nbsp; " + tag("openai") + " &nbsp; " + tag("brave") + "</p><p>" + esc(t.keyKeep) + "</p><p>" + esc(t.backupHint) + "</p><p>" + esc(t.keyNote) + "</p>" +
      (msg ? '<p class="mcs-err">' + esc(msg) + "</p>" : "") +
      '<div class="mcs-row"><button type="button" class="mcs-btn pri" data-a="savemodels">' + esc(t.save) + "</button>" +
      '<button type="button" class="mcs-btn dng" data-a="clearsec">' + esc(t.clear) + " (" + esc(t.backup.split(" (")[0]) + ")</button>" +
      '<button type="button" class="mcs-btn" data-a="back">' + esc(t.back) + "</button></div></div>";
  }
  function doSaveModels() {
    var g = function (id) { var n = document.getElementById(id); return n ? n.value.trim() : ""; };
    var pri = g("mcs-pri"), sec = g("mcs-sec"), nk = {};
    if (g("mcs-kp")) nk[pri] = g("mcs-kp");
    if (g("mcs-ks") && sec) nk[sec] = g("mcs-ks");
    if (g("mcs-kb")) nk.brave = g("mcs-kb");
    var r = saveModels(pri, sec, nk);
    modelsView(r.err || tr().saved);
  }
  function doClearBackup() {
    var m = modelState();
    if (m.err) { modelsView(m.err); return; }
    var r = saveModels(m.primary, "", {}, m.secondary || null);
    modelsView(r.err || tr().saved);
  }

  /* ---- view */
  function css() {
    if (document.getElementById("mcs-style")) return;
    var st = document.createElement("style");
    st.id = "mcs-style";
    st.textContent =
      ".mcs-pill{position:fixed;z-index:9990;right:10px;top:calc(env(safe-area-inset-top,0px) + 8px);min-height:30px;padding:0 11px;border-radius:15px;" +
      "border:1px solid rgba(127,127,127,.5);background:rgba(20,20,24,.78);color:#eee;font:600 12px/1 system-ui,sans-serif;display:flex;align-items:center;gap:6px;" +
      "-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}" +
      ".mcs-pill.in-header{position:static;z-index:auto;flex:none;margin:0;min-height:40px;padding:0 10px;border-radius:12px;background:transparent;border:1px solid var(--accent-border,rgba(127,127,127,.5));color:var(--accent,#eee);-webkit-backdrop-filter:none;backdrop-filter:none}" +
      "@media (orientation:landscape) and (max-height:600px){.mcs-pill.in-header{min-height:34px}}" +
      ".mcs-dot{width:9px;height:9px;border-radius:50%;border:1.5px solid #9aa;background:transparent}" +
      ".mcs-dot.on{background:#3ddc84;border-color:#3ddc84}.mcs-dot.warn{background:#ffb020;border-color:#ffb020}.mcs-dot.off{background:#777;border-color:#777}" +
      ".mcs-veil{position:fixed;inset:0;z-index:9995;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center}" +
      ".mcs-sheet{width:100%;max-width:560px;max-height:calc(100dvh - 24px);overflow-y:auto;box-sizing:border-box;margin:12px;padding:18px;border-radius:var(--fs-r,16px);border:1px solid var(--accent,rgba(127,127,127,.35));background:var(--win,#111);color:var(--fg,#eee);" +
      "display:flex;flex-direction:column;gap:10px;font:14px/1.4 system-ui,sans-serif}" +
      ".mcs-sheet b{font-size:16px}.mcs-sheet p{margin:0;opacity:.85}.mcs-row{display:flex;gap:10px;flex-wrap:wrap}.mcs-row>.mcs-btn{flex:1 1 auto}" +
      ".mcs-btn{min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--accent-border,rgba(127,127,127,.5));background:transparent;color:inherit;font:inherit}" +
      ".mcs-btn.pri{border-color:#3ddc84;color:#3ddc84;font-weight:600}.mcs-btn.dng{border-color:#ff6b6b;color:#ff6b6b;font-weight:600}.mcs-btn[disabled]{opacity:.4}" +
      ".mcs-in{min-height:44px;box-sizing:border-box;width:100%;padding:0 10px;border-radius:10px;border:1px solid rgba(127,127,127,.5);background:transparent;color:inherit;font:inherit}.mcs-tag{opacity:.85}" +
      ".mcs-big{font-size:22px;font-weight:700}.mcs-err{color:#ffb020}.mcs-nodes{display:flex;flex-direction:column;gap:2px;opacity:.9}" +
      ".mcs-sub{font-size:14px}.mcs-small{font-size:12px;word-break:break-word}.mcs-card{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:12px;border:1px solid rgba(127,127,127,.35)}.mcs-card.on{border-color:#3ddc84}" +
      ".mcs-apps{display:flex;flex-wrap:wrap;gap:6px}.mcs-chk{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 10px;border-radius:10px;border:1px solid rgba(127,127,127,.4)}.mcs-chk input{width:18px;height:18px;margin:0}";
    document.head.appendChild(st);
  }
  function dotClass(r) {
    var s = r && r.state;
    if (!s || r.stale) return "";
    if (s.power === "off") return "off";
    if (s.power === "on") return s.state === "DEGRADED" ? "warn" : "on";
    return "";
  }
  function paintPill() {
    var pill = document.getElementById("mcs-pill");
    if (pill) pill.querySelector(".mcs-dot").className = "mcs-dot " + dotClass(last);
  }
  function ensurePill() {
    if (!phone() || document.getElementById("mcs-pill")) return;
    css();
    var b = document.createElement("button");
    b.id = "mcs-pill"; b.type = "button"; b.className = "mcs-pill";
    b.innerHTML = '<span class="mcs-dot"></span><span>' + esc(tr().pill) + "</span>";
    b.onclick = open;
    var head = document.querySelector("header");
    if (head) {                       /* inside the header, left of the settings button, so it never covers a control */
      b.className = "mcs-pill in-header";
      var anchor = head.querySelector(".iconbtn");
      if (anchor && anchor.parentNode === head) head.insertBefore(b, anchor); else head.appendChild(b);
    } else document.body.appendChild(b);
  }
  /* Chat repaints its header from scratch; put the pill back whenever it is gone. */
  var watching = false;
  function watchPill() {
    if (watching || !window.MutationObserver) return;
    watching = true;
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      (window.requestAnimationFrame || setTimeout)(function () {
        queued = false;
        var pill = document.getElementById("mcs-pill");
        var head = document.querySelector("header");
        if (!pill) { ensurePill(); paintPill(); }
        else if (head && pill.parentNode !== head) { pill.parentNode.removeChild(pill); ensurePill(); paintPill(); }
      });
    }).observe(document.body, { childList: true, subtree: true });
  }
  /* last = {state, stale, age} from readState (or null) */
  function view(msg, busy) {
    var t = tr(), r = last, s = r && !r.stale ? r.state : null;
    var power = s ? (s.power === "on" ? t.stOn : s.power === "off" ? t.stOff : t.stUnknown) : t.stUnknown;
    var mesh = s && s.power === "on" ? (t.states[s.state] || s.state) : (s ? t.states.IDLE : "");
    var cfg = nodesCache, nodes = "", warn = "";
    if (r && r.stale && !msg) warn = fmt(t.stale, { s: r.age });
    if (s && s.nodes) {
      var ids = Object.keys(s.nodes);
      nodes = '<div class="mcs-nodes">' + ids.map(function (n) { return esc(nameOf(n)) + ": " + (s.nodes[n] ? "✓" : "✗"); }).join(" &nbsp; ") + "</div>";
      var dn = ids.filter(function (n) { return !s.nodes[n]; }).map(nameOf);
      if (s.power === "on" && dn.length) warn = fmt(t.down, { n: dn.join(", ") });
    }
    if (s && s.power === "on" && Number(s.known) === 0 && !msg) warn = t.noList;
    var plan = cfg && !cfg.err && cfg.nodes.length ? '<p><b class="mcs-sub">' + esc(t.plan) + "</b></p>" + '<div class="mcs-nodes">' + planLines(cfg, r).map(function (l) { return "<span>" + esc(l) + "</span>"; }).join("") + "</div><p class=\"mcs-small\">" + esc(t.planNote) + "</p>" : "";
    var dis = busy ? " disabled" : "";
    el.innerHTML = '<div class="mcs-sheet" role="dialog" aria-label="' + esc(t.title) + '"><b>' + esc(t.title) + "</b>" +
      '<div class="mcs-big">' + esc(power) + "</div>" +
      (mesh ? "<p>" + esc(t.mesh) + ": " + esc(mesh) + (s && s.known != null ? " · " + esc(t.nodes) + " " + esc(s.up) + "/" + esc(s.known) : "") + "</p>" : "") + nodes +
      (msg ? '<p class="mcs-err">' + esc(msg) + "</p>" : "") + (warn ? '<p class="mcs-err">' + esc(warn) + "</p>" : "") + plan + "<p>" + esc(t.offHint) + "</p>" +
      '<div class="mcs-row"><button type="button" class="mcs-btn pri" data-a="on"' + dis + ">" + esc(t.on) + "</button>" +
      '<button type="button" class="mcs-btn dng" data-a="off"' + dis + ">" + esc(t.off) + "</button>" +
      '<button type="button" class="mcs-btn" data-a="refresh"' + dis + ">" + esc(t.refresh) + "</button>" +
      '<button type="button" class="mcs-btn" data-a="phones"' + dis + ">" + esc(t.phones) + (cfg && !cfg.err ? " (" + cfg.nodes.length + ")" : "") + "</button>" +
      '<button type="button" class="mcs-btn" data-a="models"' + dis + ">" + esc(t.models) + "</button>" +
      '<button type="button" class="mcs-btn" data-a="close">' + esc(t.close) + "</button></div></div>";
  }
  function refresh(msg) {
    view(msg || tr().reading, true);
    setTimeout(function () {
      loadNodes();
      var r = readState();
      last = r.err ? null : r;
      paintPill();
      view(r.err || msg && msg !== tr().reading && msg || "", false);
    }, 30);
  }

  /* ---- Phones editor: add / edit / remove, pick the master */
  function phonesView(msg) {
    var t = tr(), cfg = loadNodes();
    if (cfg.err) { el.innerHTML = '<div class="mcs-sheet"><b>' + esc(t.phonesTitle) + '</b><p class="mcs-err">' + esc(cfg.err) + '</p><div class="mcs-row"><button type="button" class="mcs-btn" data-a="back">' + esc(t.back) + "</button></div></div>"; return; }
    var note = msg || cfg.note || "";
    var rows = cfg.nodes.map(function (n, i) {
      var m = n.id === cfg.master, e = checkNode(n, cfg.nodes);
      return '<div class="mcs-card' + (m ? " on" : "") + '"><div><b class="mcs-sub">' + esc(n.name) + (m ? " · " + esc(t.master) : "") + "</b></div>" +
        '<p class="mcs-small">' + esc(n.host + ":" + n.port) + (n.role ? " · " + esc(n.role) : "") + ((n.apps || []).length ? " · " + esc(n.apps.map(function (a) { return APP_NAME[a]; }).join(", ")) : "") + " · id " + esc(n.id) + "</p>" +
        (e ? '<p class="mcs-err">' + esc(e) + "</p>" : "") +
        '<div class="mcs-row"><button type="button" class="mcs-btn" data-a="nedit" data-i="' + i + '">' + esc(t.edit) + "</button>" +
        (m ? "" : '<button type="button" class="mcs-btn" data-a="nmaster" data-i="' + i + '">' + esc(t.makeMaster) + "</button>") +
        '<button type="button" class="mcs-btn dng" data-a="nremove" data-i="' + i + '">' + esc(t.remove) + "</button></div></div>";
    }).join("");
    el.innerHTML = '<div class="mcs-sheet" role="dialog" aria-label="' + esc(t.phonesTitle) + '"><b>' + esc(t.phonesTitle) + "</b>" +
      (rows || "<p>" + esc(t.none2) + "</p>") + (note ? '<p class="mcs-err">' + esc(note) + "</p>" : "") +
      '<div class="mcs-row"><button type="button" class="mcs-btn pri" data-a="nadd"' + (cfg.nodes.length >= MAX_NODES ? " disabled" : "") + ">" + esc(t.add) + "</button>" +
      '<button type="button" class="mcs-btn" data-a="back">' + esc(t.back) + "</button></div></div>";
  }
  function formView(i, msg, draft) {
    var t = tr(), cfg = nodesCache || loadNodes(), n = draft || (i >= 0 ? cfg.nodes[i] : { name: "", host: "", port: 9001, role: "", apps: [] });
    editing = i;
    var inp = function (id, val, ph, type) { return '<input id="' + id + '" class="mcs-in" ' + (type ? 'type="' + type + '" inputmode="' + (type === "number" ? "numeric" : "decimal") + '" ' : "") + 'autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(val) + '" placeholder="' + esc(ph) + '">'; };
    el.innerHTML = '<div class="mcs-sheet" role="dialog" aria-label="' + esc(i >= 0 ? t.edit : t.add) + '"><b>' + esc(i >= 0 ? t.edit + ": " + n.name : t.add) + "</b>" +
      "<label>" + esc(t.name) + "</label>" + inp("mcs-nn", n.name, "Phone 2") +
      "<label>" + esc(t.host) + "</label>" + inp("mcs-nh", n.host, "192.168.1.20", "text") +
      "<label>" + esc(t.port) + "</label>" + inp("mcs-np", n.port || "", "9001", "number") +
      "<label>" + esc(t.role) + "</label>" + inp("mcs-nr", n.role, "chat").replace("<input ", '<input list="mcs-roles" ') +
      '<datalist id="mcs-roles">' + ROLE_HINTS.map(function (r) { return '<option value="' + r + '">'; }).join("") + "</datalist>" +
      "<label>" + esc(t.apps) + '</label><div class="mcs-apps">' + APP_IDS.map(function (a) {
        return '<label class="mcs-chk"><input type="checkbox" data-app="' + a + '"' + ((n.apps || []).indexOf(a) >= 0 ? " checked" : "") + ">" + esc(APP_NAME[a]) + "</label>";
      }).join("") + "</div>" +
      (msg ? '<p class="mcs-err">' + esc(msg) + "</p>" : "") +
      '<div class="mcs-row"><button type="button" class="mcs-btn pri" data-a="nsave">' + esc(t.save) + "</button>" +
      '<button type="button" class="mcs-btn" data-a="phones">' + esc(t.cancel) + "</button></div></div>";
  }
  function doSaveNode() {
    var t = tr(), cfg = nodesCache || loadNodes();
    if (cfg.err) { phonesView(cfg.err); return; }
    var g = function (id) { var x = document.getElementById(id); return x ? String(x.value) : ""; };
    var apps = []; Array.prototype.forEach.call(el.querySelectorAll("input[data-app]"), function (c) { if (c.checked) apps.push(c.getAttribute("data-app")); });
    var i = editing, old = i >= 0 ? cfg.nodes[i] : null;
    var draft = { id: old ? old.id : "", name: cleanLine(g("mcs-nn"), 41), host: cleanLine(g("mcs-nh"), 16), port: Number(String(g("mcs-np")).trim()), role: String(g("mcs-nr")).replace(/[\r\n]+/g, " ").trim(), apps: apps };
    if (!old && cfg.nodes.length >= MAX_NODES) { formView(i, t.tooMany, draft); return; }
    var others = cfg.nodes.filter(function (x) { return x !== old; });
    var n = { id: old ? old.id : slug(draft.name, others.map(function (x) { return x.id; })), name: draft.name, host: draft.host, port: draft.port, role: draft.role, apps: apps };
    var e = checkNode(n, others.concat([n]));
    if (e) { formView(i, e, draft); return; }
    var next = { version: 1, master: cfg.master, nodes: cfg.nodes.slice() };
    if (old) next.nodes[i] = n; else next.nodes.push(n);
    if (!next.master && next.nodes.length === 1) next.master = n.id;   /* the first phone starts as master; the person can change it */
    e = saveNodes(next);
    phonesView(e || t.savedNodes);
  }
  function doRemoveNode(i) {
    var t = tr(), cfg = nodesCache || loadNodes();
    if (cfg.err || !cfg.nodes[i]) return;
    var ok = true; try { ok = window.confirm(fmt(t.removeQ, { n: cfg.nodes[i].name })); } catch (e) {}
    if (!ok) return;
    var next = { version: 1, master: cfg.master, nodes: cfg.nodes.filter(function (x, k) { return k !== i; }) };
    if (cfg.nodes[i].id === next.master) next.master = "";
    phonesView(saveNodes(next) || t.savedNodes);
  }
  function doMaster(i) {
    var t = tr(), cfg = nodesCache || loadNodes();
    if (cfg.err || !cfg.nodes[i]) return;
    phonesView(saveNodes({ version: 1, master: cfg.nodes[i].id, nodes: cfg.nodes }) || t.savedNodes);
  }

  /* ---- ON / OFF with the fail-safe checks */
  function setPower(on) {
    var t = tr();
    if (on) {
      var cfg = loadNodes();
      if (cfg.err) { view(cfg.err, false); return; }
      var lp = listProblem(cfg);
      if (lp) { view(lp, false); return; }
      var e = saveNodes(cfg);                       /* nodes.txt matches the list the person sees */
      if (e) { view(e, false); return; }
      var r0 = readState();
      if (r0.err || r0.stale) { last = r0.err ? null : r0; paintPill(); view(t.noDaemonOn + (r0.stale ? " " + fmt(t.stale, { s: r0.age }) : ""), false); return; }
    } else { var ok = true; try { ok = window.confirm(t.confirmOff); } catch (x) {} if (!ok) return; }
    var err = writeReq(on ? "on" : "off");
    if (err) { view(err, false); return; }
    view(t.sent, true);
    var tries = 0;
    (function poll() {
      tries++;
      var r = readState();
      if (r.state && !r.stale && r.state.power === (on ? "on" : "off")) { last = r; paintPill(); view("", false); return; }
      if (tries >= 6) { last = r.err ? null : r; paintPill(); view(on ? t.timeout : t.offSaved, false); return; }
      setTimeout(poll, 1500);
    })();
  }
  function open() {
    if (el) return;
    css();
    el = document.createElement("div");
    el.className = "mcs-veil";
    el.addEventListener("click", function (e) {
      var tg = e.target && e.target.closest ? e.target.closest("[data-a]") : e.target;
      var a = tg && tg.getAttribute && tg.getAttribute("data-a"), i = tg && tg.getAttribute ? Number(tg.getAttribute("data-i")) : -1;
      if (tg && tg.disabled) return;
      if (e.target === el || a === "close") { close(); return; }
      if (a === "on") setPower(true);
      else if (a === "off") setPower(false);
      else if (a === "refresh") refresh();
      else if (a === "models") modelsView("");
      else if (a === "back") refresh();
      else if (a === "savemodels") doSaveModels();
      else if (a === "clearsec") doClearBackup();
      else if (a === "phones") phonesView("");
      else if (a === "nadd") formView(-1, "");
      else if (a === "nedit") formView(i, "");
      else if (a === "nsave") doSaveNode();
      else if (a === "nremove") doRemoveNode(i);
      else if (a === "nmaster") doMaster(i);
    });
    document.body.appendChild(el);
    refresh();
  }
  function close() { if (el) { el.remove(); el = null; } }

  window.MeridianClusterSwitch = { open: open, close: close, readState: readState, loadNodes: loadNodes, saveNodes: saveNodes, route: route, planText: planText,
    _writeReq: writeReq, _saveModels: saveModels, _modelState: modelState, _slug: slug, _listProblem: listProblem, _checkNode: checkNode };
  function start() { ensurePill(); watchPill(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
