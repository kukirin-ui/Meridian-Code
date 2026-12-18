/* Chat's page kit (front/chat-kit): what every part of the Chat page shares, so no part reaches up into the app for it.
   The saved state (prefs, cfg, chats, X and the files store), the turn's shared flags, the redraw request (paint: the app
   hands in the function that draws the page, paintWith), and the small page tools (toast, haptic, icons, the status line).
   It needs nothing above the kernel; it loads before every station's part of the page. */

/* Core's work for Chat: the tlm.work.chat port, one entry per job id (docs/ports.json) */

/* ---------- 3.0.00 Teacher: the online seat teaches the local adapters (Instructions › Teacher) ----------
   1. On failure (on with Teacher): a Me-mode command or file check of a fixer-shell or code-* turn failed. The teacher
      gets the same turn, its command runs through the same path, and when it passes, the turn's prompt with the
      teacher's answer is a training row for that slot (outcome "pass", teacher: the seat). It counts toward Me mode's 6.
   2. In the background (its own switch, off): after a local answer, one request asks the teacher for its own answer and
      a verdict; when the teacher's is better it is saved for that slot (outcome "teacher"). Never shown in the chat.
   3. Items for a slot (Adapters page): the teacher writes Q&A items in the library's form, saved to Download/meridian-qa;
      Clean-Meridian's tools/qa_review.py checked them; Meridian-Code has no review tool for them yet.
   Every request carries Settings' cost limit per turn (maxUsdPerTurn); nothing runs without an online seat with a key. */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("app.busy", function () { return busy; });
MeridianPage.provide("app.live", function () { return live; });
MeridianPage.provide("app.prefs", function () { return prefs; });
MeridianPage.provide("app.view", function () { return view; });
MeridianPage.provide("chat.state", function () { return { state: X, save: saveX }; });

function rescueSeat() {
  return (cfg.seats || []).find(function (s) {
    if (!s || !s.provider || s.provider === "custom" || s.mode === "local") return false;
    try { return !!MeridianPhone.hasProviderKey(s.provider); } catch (e) { return false; }
  }) || null;
}

function teacherSeat() {
  const s = X.teacherSeat ? (cfg.seats || []).find(function (x) { return x.id === X.teacherSeat; }) : null;
  if (s && s.provider && s.provider !== "custom" && s.mode !== "local") { try { if (MeridianPhone.hasProviderKey(s.provider)) return s; } catch (e) { } }
  return rescueSeat();
}

function meshTune() {
  const t = X.mesh.tune || {};
  return { threads: Number(t.threads) || 2, ngl: t.ngl == null || t.ngl === "" ? 99 : Number(t.ngl), ctx: Number(t.ctx) || 8192, think: !!t.think, freeRam: t.freeRam !== false, auto: t.auto !== false,
    n: /^\d+$/.test(String(t.n)) ? String(t.n) : "", heatC: Number(t.heatC) >= 30 ? Number(t.heatC) : 0 };   /* 0 = off until the owner sets it */
}

function coreRecord(id) { try { const e = MeridianBus.read("tlm.work.chat", id); return e ? e.data : null; } catch (e) { return null; } }
function meshPath(f) { f = String(f || "").trim().replace(/^~(?=\/|$)/, TERMUX_HOME); return f.charAt(0) === "/" ? f : String(X.mesh.dir || "").replace(/\/+$/, "") + "/" + f; }
/* embedding models and rerankers never chat: they sit on the embedding port and the reranker, not on a chat seat */
function isEmbeddingModel(m) { return /embedding|rerank/i.test(String((m && m.file) || "") + " " + String((m && m.name) || "")); }
function meshModels() { return ((X.mesh && X.mesh.models) || []).filter(function (m) { return !isEmbeddingModel(m); }); }
/* ---------- 2.6.13: the fix ladder (its seats in Tweaks › Ports, kept by Tweaks › Framework) ----------
   Parallel's Diagnose fixes in up to three steps, a model of its own for each on its own llama-server:
     FIXER   8080  the model that answers, or the one picked: three candidates
     HELPER  8081  any model picked: the fixer's failed attempts plus the debugger's view; it looks at the problem anew
     JUDGE   8082  any model picked: both attempts, what each did, the debugger's view; it writes the last fix
   A step runs only when the one before failed the Sandbox (f_k = F(x,e); h = H(x,e,f*,D); j = J(x,e,f*,h,D)).
   Every model runs with its own full llama.cpp settings (its card in Tweaks). 3.0.37: Core starts a line a job needs
   (the Framework below), from ~/.meridian/ports/<port>/start.sh, which Chat writes with every model job. */
/* 3.0.30 the seats come from the generated server/job topology: main/helper are named servers, Chat's judge uses
   the router's format seat; any model size (the owner's choice, no limit) */
function rolePort(name, fallback) {
  try {
    const m = window.MeridianBus && MeridianBus.models();
    const servers = m && m.servers || {};
    const serverPort = Object.keys(servers).find(function (k) {
      return servers[k].owner === "chat" && servers[k].name === name;
    });
    if (serverPort) return Number(serverPort);
    /* Chat's judge is the router's format seat. The router's judge job belongs to Fixer/Forge review. */
    const routeName = name === "judge" ? "format" : name;
    const job = m && m.jobs && m.jobs[routeName];
    if (job && job.kind === "seat" && Array.isArray(job.ports) && job.ports.length === 1) {
      const port = Number(job.ports[0]), seat = servers[String(port)];
      if (Number.isInteger(port) && port >= 1024 && port <= 65535 && seat && seat.owner === "chat") return port;
    }
  } catch (e) { }
  return fallback === undefined ? -1 : fallback;
}
function pipeState() {
  if (!X.pipe || typeof X.pipe !== "object") X.pipe = {};
  const p = X.pipe;
  if (p.v !== 2) { delete p.reader; delete p.rt; p.helper = ""; p.judge = ""; p.up = {}; p.sig = {}; p.nctx = {}; p.ran = {}; p.v = 2; }
  ["up", "sig", "nctx", "ran"].forEach(function (k) { if (!p[k] || typeof p[k] !== "object") p[k] = {}; });
  if (typeof p.fixer !== "string") p.fixer = "";
  return p;
}
function pipeModel(id) { return id ? meshModels().find(function (m) { return m.id === id; }) || null : null; }
/* the fixer: the one picked, else the model chosen to answer (locked), else the one loaded */
function fixerModel() { const p = pipeState(); return pipeModel(p.fixer) || pipeModel(X.mesh.lock) || pipeModel(X.mesh.loaded) || null; }
/* a helper or judge: picked, its file there, and not the fixer itself (the fixer looks again on its own then) */
function roleModel(r) { const m = pipeModel(pipeState()[r]), f = fixerModel(), spec = ROLES[r]; return m && !m.missing && spec && !(f && f.id === m.id) ? m : null; }
/* Termux's home folder: models live in ~/models unless the person picks another folder */
const TERMUX_HOME = "/data/data/com.termux/files/home", TERMUX_MODELS = TERMUX_HOME + "/models";
/* The main seat and role seats are resolved from the generated server/job topology; no numeric port copy lives here. */
const MAIN_PORT = rolePort("main");
/* 3.0.32 Free RAM: background apps are stopped one by one, but never the Meridian family (its pages and Core's work keep
   running), Termux (the models) or the keyboard. "am kill-all" also ended the family's own pages in the background. */
const ROLES = { helper: { port: rolePort("helper"), log: "~/.meridian/llama-helper.log", title: "Helper · classify and help · any size", n: 2 }, judge: { port: rolePort("judge"), log: "~/.meridian/llama-judge.log", title: "Judge · format and judge · any size", n: 3 } };
const ROLE_KEYS = ["helper", "judge"];
/* one removal at a time. The list changes only after every server of that model has stopped. */
var meshDropId = "";
var loadBusy = "";
function meshStarting() {
  if (loadBusy) {
    const m = (X.mesh && X.mesh.models || []).find(function (x) { return x.id === loadBusy; });
    return (m ? m.name : "A model") + " is starting. Wait until that finishes.";
  }
  if (typeof roleBusy !== "undefined" && roleBusy) return "A model is starting. Wait until that finishes.";
  return "";
}
function meshPhase() {
  if (loadBusy) return "starting";
  if (meshDropId) return "stopping";
  const p = X.mesh && X.mesh.phase;
  if (p === "running" || p === "stopped" || p === "unknown") return p;
  return X.mesh && X.mesh.loaded ? "running" : "unknown";
}
function meshMark(m) {
  if (!m) return "";
  if (loadBusy === m.id) return "starting";
  if (meshDropId === m.id) return "stopping";
  if (X.mesh && X.mesh.loaded === m.id) return meshPhase() === "unknown" ? "not confirmed" : "running";
  return meshPhase() === "stopped" ? "stopped" : "";
}
function meshBusy() {
  if (!meshDropId) return "";
  const m = (X.mesh && X.mesh.models || []).find(function (x) { return x.id === meshDropId; });
  return (m ? m.name : "A model") + " is being removed. Wait until that finishes.";
}
function meshDrop(m) {
  if (!m || !(X.mesh && X.mesh.models || []).some(function (x) { return x.id === m.id; })) return Promise.resolve({ ok: false, why: "That model is not in the list." });
  if (meshDropId) return Promise.resolve({ ok: false, why: meshBusy() });
  const startHold = meshStarting();
  if (startHold) return Promise.resolve({ ok: false, why: startHold });
  meshDropId = m.id;
  const p = pipeState();
  const roles = ROLE_KEYS.filter(function (r) { return p.up[r] === m.id; });
  const stopped = [], still = [];
  let step = "";
  let chain = Promise.resolve(true);
  roles.forEach(function (r) {
    chain = chain.then(function (prev) {
      if (prev === false) { still.push(r); return false; }
      step = r;
      return roleStop(r).then(function (ok) {
        if (ok === false) { still.push(r); return false; }
        stopped.push(r); return true;
      });
    });
  });
  const fail = function (why) {
    if (step && stopped.indexOf(step) < 0 && still.indexOf(step) < 0) still.push(step);
    if (X.mesh.loaded) X.mesh.phase = still.indexOf("fixer") >= 0 ? "unknown" : "running";
    else X.mesh.phase = still.length ? "unknown" : "stopped";
    meshDropId = "";
    saveX(); chatFire("engine"); if (typeof paint === "function") paint();
    return { ok: false, partial: stopped.length > 0, stopped: stopped.slice(), still: still.slice(), why: why };
  };
  /* A rejection from roleStop or the port-8080 stop skips the next then's success.
     MDN: the onRejected of the following then receives it. Returning a result here fulfills the caller's promise,
     so a toast cannot treat a thrown stop as a removal. The list is still untouched. */
  return chain.then(function (ok) {
    if (ok !== false && X.mesh && X.mesh.loaded === m.id) {
      step = "fixer";
      return termuxRun(killPort(MAIN_PORT), 40).then(function (res) {
        if (!portStopResult(MAIN_PORT, res && res.out).gone) { still.push("fixer"); return false; }
        X.mesh.loaded = ""; stopped.push("fixer"); return true;
      });
    }
    return ok !== false;
  }).then(function (ok) {
    if (ok === false) return fail(m.name + " was not removed. " + (still.length ? still.join(" and ") : "the server") + " is still running it.");
    const i = X.mesh.models.findIndex(function (x) { return x.id === m.id; });
    if (i >= 0) X.mesh.models.splice(i, 1);
    if (X.mesh.lock === m.id) X.mesh.lock = "";
    if (X.mesh.loaded === m.id) X.mesh.loaded = "";
    ["fixer", "helper", "judge"].forEach(function (k) { if (p[k] === m.id) p[k] = ""; });
    if (typeof chats !== "undefined") chats.forEach(function (c) { if (c.meshOn) delete c.meshOn[m.id]; });
    if (typeof saveChats === "function" && typeof chats !== "undefined") saveChats(chats);
    if (!X.mesh.loaded) X.mesh.phase = "stopped";
    meshDropId = "";
    saveX(); chatFire("engine"); chatFire("ports"); if (typeof paint === "function") paint();
    return { ok: true, partial: false, stopped: stopped.slice(), still: [], why: m.name + " was removed from the list. The file stays." };
  }, function () { return fail(m.name + " was not removed. The stop did not finish."); });
}

function loadPrefs(){ try{ return Object.assign({}, defaultPrefs, JSON.parse(localStorage.getItem(PREFS_KEY)||"{}")); }catch(e){ return Object.assign({}, defaultPrefs); } }
function savePrefs(p, fromFamily){
  try{ localStorage.setItem(PREFS_KEY, JSON.stringify(p)); }catch(e){}
  if (fromFamily || !window.MeridianFamily) return;   /* shared keys follow the newest change; accent stays per app */
  const o = {};
  FAMILY_SYNC_KEYS.forEach(function (k) { if (p[k] !== undefined) o[k] = p[k]; });
  o.vpnOnly = !!cfg.vpnOnly;   // shared with Meridian Core
  try { MeridianFamily.put(JSON.stringify(o)); } catch (e) {}
}
function loadCfg(){ let c; try{ c = Object.assign({}, defaultCfg, JSON.parse(localStorage.getItem(CFG_KEY)||"{}")); }catch(e){ c = Object.assign({}, defaultCfg); }
  if (c.provider && RETIRED_PROV[c.provider]) c.provider = RETIRED_PROV[c.provider];
  if (c.models) { Object.keys(RETIRED_PROV).forEach(function (k) { delete c.models[k]; }); if (/^google\//.test(c.models.openrouter || "")) delete c.models.openrouter; }
  return c; }
function saveCfg(c){ try{ localStorage.setItem(CFG_KEY, JSON.stringify(c)); }catch(e){} chatFire("cfg", c); }   /* the family start size */
function loadChats(){ try{ return JSON.parse(localStorage.getItem(CHAT_KEY)||"[]"); }catch(e){ return []; } }
function saveChats(c){ try{ localStorage.setItem(CHAT_KEY, JSON.stringify(c)); }catch(e){} }
function saveX() { try { localStorage.setItem(X_KEY, JSON.stringify(Object.assign({}, X, { drawer: false }))); } catch (e) { toast("Storage is full. Delete some files in Files."); } }
function idb() {
  return new Promise(function (res) {
    if (DB.db) return res(DB.db);
    try {
      const r = indexedDB.open("mchat-files", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("f"); };
      r.onsuccess = function () { DB.db = r.result; res(DB.db); };
      r.onerror = function () { res(null); };
    } catch (e) { res(null); }
  });
}
function fput(id, v) { return idb().then(function (d) { if (!d) return; return new Promise(function (r) { const t = d.transaction("f", "readwrite"); t.objectStore("f").put(v, id); t.oncomplete = r; t.onerror = r; }); }); }
function fget(id) { return idb().then(function (d) { if (!d) return null; return new Promise(function (r) { const q = d.transaction("f").objectStore("f").get(id); q.onsuccess = function () { r(q.result || null); }; q.onerror = function () { r(null); }; }); }); }
function fdel(id) { return idb().then(function (d) { if (!d) return; d.transaction("f", "readwrite").objectStore("f").delete(id); }); }
function proj() { return X.projects.find(function (p) { return p.id === X.activeProject; }) || null; }
function curChat() { return chats.find(function (c) { return c.id === view.id; }) || null; }
function toast(m){ const el=document.getElementById("toast"); if(el){ el.textContent=m; el.classList.remove("hidden"); setTimeout(()=>el.classList.add("hidden"),2400);} }
function svg(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ic[n] || "") + '</svg>'; }
function haptic() { try { if (prefs.haptics !== false) MeridianPhone.haptic(); } catch (e) {} }
/* 3.0.32: what the family status shows (meridian-watch.js) */
function watchSay(what, level) { try { if (MeridianPage.need("shell.watch")) MeridianPage.need("shell.watch").say(what, level); } catch (e) { } }
/* Meridian Chat: the whole app in one script (index.html holds the kit, the family shell and the markup root).
   State: prefs (m-prefs), cfg (m-chat-cfg: online provider and seats), chats (m-chat-threads),
   X (mchat-v17: projects, instructions, memory, files, prompts, skills, the local mesh).
   paint() draws everything from state; bind() wires the drawn page. Native calls in: window.__meridianEvent,
   __meridianData, __coreAsync, meridianLinked, meridianMesh, mFamilyPrefsPull.
   All rights reserved. */
const BUILD = { private: false, appName: "Meridian Chat", pkg: "com.meridian.chat" };
const PREFS_KEY = "m-prefs";
const FAMILY_SYNC_KEYS = ["theme", "lang", "motion", "haptics", "notices", "refresh"];   /* family settings sync (Core first, else peers) */
const CFG_KEY = "m-chat-cfg";
const CHAT_KEY = "m-chat-threads";
const defaultPrefs = { theme:"oled", accent:"meridian", refresh:"normal", haptics:true, motion:"system", lang:"en", notices:true };
const defaultCfg = {
  mode: "online",
  provider: "groq",
  baseUrl: "",
  model: "openai/gpt-oss-120b",
  models: {},
  vpnOnly: false,
  maxUsdPerTurn: 0.25,
  quality: "balanced",
  stepBudget: 16,
  icm: true,
  activeSeat: "seat1",
  seats: [
    {id:"seat1", name:"Seat 1", stay:true, mode:"online", provider:"groq", model:"openai/gpt-oss-120b"},
    {id:"seat2", name:"Seat 2", stay:false, mode:"online", provider:"openai", model:"gpt-6-luna"},
    {id:"seat3", name:"Seat 3", stay:false, mode:"online", provider:"custom", model:"local"}
  ]
};
/* providers the owner removed: a seat or setting that still names one moves to the first free provider */
const RETIRED_PROV = { gemini: "groq" };
let prefs = loadPrefs();
let cfg = loadCfg();
let chats = loadChats();
let view = { name:"room", id: (chats[0] && chats[0].id) || null };
let draft = "";
let busy = false;
// ---- Agent turns (native worker thread; events arrive via window.__meridianEvent) ----
const pending = {};          // turn id -> {resolve}
let live = null;             // {id, text, status} for the streaming bubble
const X_KEY = "mchat-v17";
const DEF = { projects: [], activeProject: "", instructions: "", tone: "", memory: [], files: [], prompts: [
  { id: "p1", title: "Explain like a senior engineer", text: "Explain this step by step like a senior engineer would to a junior. Keep it short and concrete." },
  { id: "p2", title: "Review this code", text: "Review the attached code. List bugs first, then risky parts, then small improvements." },
  { id: "p3", title: "Summarise the files", text: "Summarise every attached file in 3 bullet points each, then tell me what is missing." }
], skills: {}, drawer: false, online: false };   /* 3.0.00 nothing leaves the phone unless the owner turns it on: online answers are opt-in */
let X = (function () { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(X_KEY) || "{}")); } catch (e) { return Object.assign({}, DEF); } })();
let xsheet = null;
let pendingAtt = [];
/* ---------- IndexedDB for file bodies (images and text), metadata stays in X.files ---------- */
const DB = { db: null };
/* ---------- helpers ---------- */
const ic = {
  /* 3.0.32 the drawer's own icons for Tweaks, Model Lab, Adapters and the prompts */
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
  plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5"/>', quote: '<path d="M5 6h14v10H9l-4 3z"/><path d="M9 10h6M9 13h4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>', plus: '<path d="M12 5v14M5 12h14"/>', send: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  folder: '<path d="M3 7h6l2 2h10v10H3z"/>', doc: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>', mem: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', lib: '<path d="M5 5h14M5 12h14M5 19h9"/>', term: '<path d="M4 6h16v12H4zM7 10l3 2-3 2M12 15h5"/>',
  core: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>', par: '<path d="M7 4v16M17 4v16M4 12h6M14 12h6"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/>', wifioff: '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-2.3-1.6M2 9.5a15 15 0 0 1 4.5-2.9M22 9.5A15 15 0 0 0 11 5.1M12 20h.01"/>', star: '<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z"/>',
  chip: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/>', desk: '<rect x="4" y="5" width="16" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6A7 7 0 0 0 19 12z"/>',
  img: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>', zip: '<path d="M6 3h12v18H6zM11 5h2M11 8h2M11 11h2M10 14h4v3h-4z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>', git: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 8v8M18 10c0 4-6 3-10 6"/>', hf: '<circle cx="12" cy="12" r="8"/><path d="M9 10h.01M15 10h.01M8.5 14c1.8 2 5.2 2 7 0"/>', bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', therm: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/>', shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>', bat: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 11v2"/>', gpu: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h4v4H7zM14 10h3M14 14h3"/>', layers: '<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"/>', phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', ram: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 7v10M11 7v10M15 7v10M5 17v2M19 17v2"/>', play: '<path d="M8 5l11 7-11 7z"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>', trash: '<path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13"/>', fam: '<circle cx="12" cy="12" r="8"/><path d="M12 3v18M13.5 9.5 16 12l-2.5 2.5"/>', pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>'
};

/* the redraw request: every part of the page asks for it with paint(); the app hands in the one function that draws the
   whole page (paintWith(paintPage) in chat-front-chat.js). Until then nothing is drawn. */
let painter = null;
function paintWith(fn) { painter = fn; }
function paint() { if (painter) return painter(); }
/* the page's events: a part says something changed (chatFire), the part that acts on it listens (chatOn), so neither has
   to reach into the other. "cfg": the online seats were saved (cloud/platforms tells the family); "engine": the engine's
   state changed (bus/link tells Core); "ports": the ports' start scripts have to be written again (residency-manager);
   "model-file": a model file arrived (model-catalog adds it to the list). Listeners run in the
   order they were added, in the caller's turn, and an error in one reaches the caller, as a direct call would. */
const chatEars = {};
function chatOn(name, fn) { (chatEars[name] = chatEars[name] || []).push(fn); }
function chatFire(name, value) { (chatEars[name] || []).forEach(function (fn) { fn(value); }); }
/* the page's slots: a part that sits higher hands in the function a lower part calls (chatSlot), so the lower part never
   needs the higher one. "send": agent/turn's doSend (a command's result goes back into the chat); "brief": agent/turn's
   roomBrief (the room's system text); "rescue": agent/rescue's teacherRescue (the teacher looks at a failed build). A slot
   nobody filled throws, as a missing function would. */
const chatSlots = {};
function chatSlot(name, fn) { chatSlots[name] = fn; }
function chatCall(name) { const fn = chatSlots[name]; if (!fn) throw new Error("nothing fills the page's slot " + name); return fn.apply(null, Array.prototype.slice.call(arguments, 1)); }
