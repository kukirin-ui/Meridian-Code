/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. The page's state, data and start-up, in their old order; loaded last. */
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
/* 3.0.30 the owner's decision: online models are switched off for now (local models only). Chat's own turns (startTurn), the
   teacher (teacherAsk) and the Online choice stop here; the other apps are stopped in Chat's CloudGate with the same words
   (CloudGate.ONLINE_OFF). The provider settings and keys stay as they are, so switching it back on is this one line.
   Test pages only: tests/bridges.js (window.__mf, which no app has) sets onlineOn, so the online features keep their tests
   while they are off; tests/onlineofftest.js checks the switch itself with it unset. */
const ONLINE_OFF = window.__mf && window.__mf.onlineOn ? "" : "Online models are switched off in Meridian for now (local models only).";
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

// Online providers, all through the OpenAI-compatible chat API. Checked on the providers' official pages on 15.11.2026.
// The phone side holds the same base URLs (d0.smali); the page only sends the id.
const PROV_CHECKED = "Checked 15.11.2026";
const PROVIDERS = [
  {id:"groq", band:"Free", name:"Groq", base:"https://api.groq.com/openai/v1", model:"openai/gpt-oss-120b", key:"https://console.groq.com/keys", limits:"https://console.groq.com/docs/rate-limits",
   note:"Free plan, no card. openai/gpt-oss-120b and qwen/qwen3.8-27b: 30 requests a minute, 1,000 a day, 8K tokens a minute and 200K a day, counted per organization; your own limits are on the Limits page of your console. Tools work, parallel tool calls do not. Groq says it keeps no prompts by default."},
  {id:"openrouter", band:"Free", name:"OpenRouter", base:"https://openrouter.ai/api/v1", model:"openai/gpt-oss-120b:free", key:"https://openrouter.ai/settings/keys", limits:"https://openrouter.ai/docs/api-reference/limits",
   note:"Only models ending in :free are free: 20 requests a minute and 50 a day, or 1,000 a day once you have bought 10 USD of credits in total. Training depends on the provider behind each model. A model without :free bills you."},
  {id:"mistral", band:"Free", name:"Mistral", base:"https://api.mistral.ai/v1", model:"mistral-small-2603", key:"https://console.mistral.ai", limits:"https://help.mistral.ai/en/articles/698531-why-am-i-hitting-api-rate-limits-and-how-do-i-increase-them",
   note:"Free mode, no card. Low limits per model, shown in Admin Console, Limits. Mistral's help page says requests on the free plan may be used to train its models; you can opt out in Admin Console, Privacy."},
  {id:"cerebras", band:"Trial, needs a card", name:"Cerebras", base:"https://api.cerebras.ai/v1", model:"gpt-oss-120b", key:"https://cloud.cerebras.ai", limits:"https://inference-docs.cerebras.ai/support/rate-limits",
   note:"Trial only, not free for good. Needs a card: a one-time 5 USD credit after you add a payment method, expiring 30 days later. Trial limits per model: 5 requests a minute and 1M tokens a day (gpt-oss-120b, qwen-3.8-27b). The trial context is smaller than the paid one."},
  {id:"nvidia", band:"Prototyping only", name:"NVIDIA NIM", base:"https://integrate.api.nvidia.com/v1", model:"nvidia/nemotron-3-super-120b-a12b", key:"https://build.nvidia.com/settings", limits:"https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317",
   note:"Prototyping and testing only, not for production. No card. Limits are shown only in your build.nvidia.com account; NVIDIA staff on its forum describe the free limit as 40 requests a minute, not raised for free accounts. OpenRouter lists NVIDIA as a provider that may train on data. Tool calling is not verified here."},
  {id:"openai", band:"Paid", name:"OpenAI", base:"https://api.openai.com/v1", model:"gpt-6-luna", key:"https://platform.openai.com/api-keys", limits:"https://developers.openai.com/api/docs/pricing",
   note:"Paid, no free tier for text models. gpt-6-luna: 0.10 USD per million tokens in, 0.50 out. The address is api.openai.com, not openai.com or chatgpt.com."},
  {id:"xai", band:"Paid", name:"Grok (xAI)", base:"https://api.x.ai/v1", model:"grok-4.3", key:"https://console.x.ai", limits:"https://docs.x.ai/developers/rate-limits",
   note:"Paid: load credits in the xAI Console before the first request. grok-4.3: 1.25 USD per million tokens in, 2.50 out, 1M-token context; prompts of 200K tokens or more cost more. The address is api.x.ai, not grok.com or x.com. xAI (Grok) is not Groq."},
  {id:"custom", band:"Other", name:"Custom", base:"", model:"", key:"", limits:"",
   note:"Any https address that speaks the OpenAI chat API. Write the address, the model and the key yourself."}
];
/* providers the owner removed: a seat or setting that still names one moves to the first free provider */
const RETIRED_PROV = { gemini: "groq" };
let prefs = loadPrefs();
let cfg = loadCfg();
if(!Array.isArray(cfg.seats) || !cfg.seats.length) cfg.seats = defaultCfg.seats.map(function(s){ return Object.assign({}, s); });
cfg.seats = cfg.seats.map(function(s){ return normalizeSeat(s); });
/* 2.5.0: the old default seat names were roles; a seat that still has one becomes Seat 1, 2 or 3 (names you gave stay) */
const OLD_SEAT = { clerk: ["Clerk", "Seat 1"], scout: ["Scout", "Seat 2"], scribe: ["Scribe", "Seat 3"] };
cfg.seats.forEach(function(s){ const o = OLD_SEAT[s.id]; if(o && s.name===o[0]) s.name = o[1]; });
if(cfg.icm === undefined) cfg.icm = true;
if(!cfg.activeSeat || !cfg.seats.some(function(s){ return s.id===cfg.activeSeat; })) cfg.activeSeat = cfg.seats[0].id;
if(prefs.uiScale == null) prefs.uiScale = 0.8;
applyChrome();

const FAMILY = [
  { id:"gaming", label:"Meridian Gaming", pkg:"com.meridian.shell.gaming", accent:"#FF5A1F" },
  { id:"parallel", label:"Parallel", pkg:"com.meridian.parallel", accent:"#3B9EFF" },
  { id:"chat", label:"Meridian Chat", pkg:"com.meridian.chat", accent:"#8B6CFF" },
  { id:"nullcloud", label:"NullCloud", pkg:"com.meridian.nullcloud", accent:"#22D3A6" }
];
let chats = loadChats();
let termuxCwd = "$HOME";
let termuxState = { status:"idle", lines:[], file:null, text:"", err:"" };
let view = { name:"room", id: (chats[0] && chats[0].id) || null };
let draft = "";
let busy = false;
if(!cfg.models || typeof cfg.models!=="object") cfg.models={};
if(!PROVIDERS.some(p=>p.id===cfg.provider)) cfg.provider="groq";
if(cfg.model && !cfg.models[cfg.provider]) cfg.models[cfg.provider]=cfg.model;
let keyPresent = false;
/* a key another app moved into Chat (Parallel's old API platforms): when Chat's own online seat has no key, it takes that one */
(function takeMovedSeat(){
  let st = null; try{ st = window.MeridianCloud ? JSON.parse(MeridianCloud.seat()) : null; }catch(e){ st = null; }
  const mine = familySeat(cfg);
  if(st && st.provider && st.key && st.provider !== mine.provider && !hasKey(mine.provider) && PROVIDERS.some(p => p.id === st.provider)){
    const ss = cfg.seats || [], a = ss.find(x => x.id === cfg.activeSeat), on = a && a.mode !== "local" && a.provider ? a : ss.find(x => x.mode !== "local" && x.provider);
    if(on){ on.provider = st.provider; on.model = st.model || provById(st.provider).model; }
    cfg.provider = st.provider; cfg.models[st.provider] = st.model || provById(st.provider).model;
    if(st.provider === "custom" && st.base) cfg.baseUrl = st.base;
  }
  saveCfg(cfg);
})();

// ---- Agent turns (native worker thread; events arrive via window.__meridianEvent) ----
const pending = {};          // turn id -> {resolve}
let live = null;             // {id, text, status} for the streaming bubble
const hfUi = { q:"", repos:null, repo:"", files:null, msg:"", busy:false };
let paintedChat = null, paintedSheet;


window.mFamilyPrefsPull = function () {
  if (!window.MeridianFamily) return;
  let s = null;
  try { s = JSON.parse(MeridianFamily.get() || "null"); } catch (e) { s = null; }
  if (!s) return;
  let changed = false;
  FAMILY_SYNC_KEYS.forEach(function (k) {
    if (s[k] === undefined || String(prefs[k]) === String(s[k])) return;
    prefs[k] = s[k];
    changed = true;
  });
  if (typeof s.vpnOnly === "boolean" && s.vpnOnly !== !!cfg.vpnOnly) { cfg.vpnOnly = s.vpnOnly; saveCfg(cfg); changed = true; }
  if (changed) { savePrefs(prefs, true); applyChrome(); paint(); }
};

const X_KEY = "mchat-v17";
const DEF = { projects: [], activeProject: "", instructions: "", tone: "", memory: [], files: [], prompts: [
  { id: "p1", title: "Explain like a senior engineer", text: "Explain this step by step like a senior engineer would to a junior. Keep it short and concrete." },
  { id: "p2", title: "Review this code", text: "Review the attached code. List bugs first, then risky parts, then small improvements." },
  { id: "p3", title: "Summarise the files", text: "Summarise every attached file in 3 bullet points each, then tell me what is missing." }
], skills: {}, drawer: false, online: false };   /* 3.0.00 nothing leaves the phone unless the owner turns it on: online answers are opt-in */
/* Termux's home folder: models live in ~/models unless the person picks another folder */
const TERMUX_HOME = "/data/data/com.termux/files/home", TERMUX_MODELS = TERMUX_HOME + "/models";
const X_FRESH = (function () { try { return !localStorage.getItem(X_KEY); } catch (e) { return false; } })();   /* a new install: nothing saved yet */
let X = (function () { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(X_KEY) || "{}")); } catch (e) { return Object.assign({}, DEF); } })();
if (!X.v19) { X.v19 = true; X.skills = { code: true, graphics: true, understanding: true, revenue: true }; X.web = X.web || "auto"; X.icm = false; try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {} }
if (!X.v236) { X.v236 = true; X.skills = {}; for (let b = 1; b <= 13; b++) X.skills[b] = true; try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {} }
/* 2.4.2: the master cards from one-tree.js are skill cards too */
try { const OC = (window.ONE_TREE || {}).cards || {}; window.SKILL_CARDS = window.SKILL_CARDS || {}; Object.keys(OC).forEach(function (id) { if (!window.SKILL_CARDS[id]) window.SKILL_CARDS[id] = { t: "master", title: OC[id].title, body: OC[id].body }; }); } catch (e) {}
if (!X.kept) X.kept = [];
/* legacy card ID -> branch number of the One Knowledge Tree */
let CARDBR = null;
let CARDSUB = null;
if (!X.v20) {
  X.v20 = true;
  try {
    const seats = cfg.seats || []; const web = seats.find(function (x) { return x.id === "web"; }); const loc = seats.find(function (x) { return x.id === "localqwen"; });
    if (web && loc) { web.stay = false; loc.stay = true; cfg.activeSeat = "localqwen"; saveCfg(cfg); }
  } catch (e) {}
  try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {}
}
if (!X.v21) {
  X.v21 = true;
  X.mesh = { on: true, lock: "", loaded: "", dir: TERMUX_MODELS, models: [] };   /* 2.4.5: only models you add or Find finds */
  try {
    (cfg.seats || []).forEach(function (x) { x.stay = false; });
    cfg.activeSeat = "localqwen"; cfg.baseUrl = "http://127.0.0.1:8080/v1"; saveCfg(cfg);
  } catch (e) {}
  try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {}
}
if (!X.v232) { X.v232 = true; X.choice = ""; if (X.mesh) X.mesh.on = false; try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {} }
/* 2.4.4: the default folder becomes Termux ~/models. Models already in the list keep their files: a bare file name
   gets the old folder written in front of it, so nothing has to be found again. */
if (!X.v244) {
  X.v244 = true;
  if (X.mesh) {
    const was = String(X.mesh.dir || "").replace(/\/+$/, "");
    (X.mesh.models || []).forEach(function (m) {
      if (m.file && m.file.charAt(0) !== "/" && was) m.file = was + "/" + m.file;
      if (m.mmproj && m.mmproj.charAt(0) !== "/" && was) m.mmproj = was + "/" + m.mmproj;
    });
    X.mesh.dir = TERMUX_MODELS;
  }
  try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {}
}
/* 2.4.5: Chat's local answers come only from the Termux mesh. Seats on the old in-app engine move to it;
   your Local / Online choice stays as it is. */
if (!X.v245s) {
  X.v245s = true;
  try {
    let moved = false;
    (cfg.seats || []).forEach(function (x) { if (x.mode === "local") { x.mode = "online"; x.provider = "custom"; x.model = "local"; moved = true; } });
    if (cfg.mode === "local") { cfg.mode = "online"; cfg.provider = "custom"; moved = true; }
    if (moved) { if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || "")) cfg.baseUrl = "http://127.0.0.1:8080/v1"; saveCfg(cfg); }
  } catch (e) {}
  try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {}
}
/* 3.0.18 local first: a new install starts on Local (the Termux mesh); online stays opt-in. A saved choice is kept. */
if (X_FRESH && !X.choice) { X.choice = "local"; if (X.mesh) X.mesh.on = true; try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {} }
if (X.mesh) X.mesh.xfer = null;
let rowMenu = null, undoChat = null;   /* the chat whose Rename / Delete row is open; the chat just deleted (Undo) */
/* 3.0.00: when the finger went down on a chat in the list, and when a long press last opened or closed a row's menu. Kept here,
   not on the button: the menu's paint() draws new buttons, and Android's own long press (contextmenu) and the click that ends the
   press then reach the new button. With the state on the button they closed the menu again ("Rename" flashed and was gone) or
   opened the chat. One press now opens or closes the menu once, and the click that ends it opens nothing. */
let rowDownAt = 0, rowMenuAt = 0;
let drawerOpen = false, xsheet = null, xsearch = "", pendingAtt = [], attBusy = false, listening = false;
let turnSteps = [], turnStart = 0, turnTimer = 0;

/* ---------- IndexedDB for file bodies (images and text), metadata stays in X.files ---------- */
const DB = { db: null };

/* 2.5.0: the old Desk page is gone; its projects and imported notes move into Projects and Files once */
if (!X.v250d) {
  X.v250d = true;
  try {
    const d = JSON.parse(localStorage.getItem("m-chat-desk") || "{}");
    (d.projects || []).forEach(function (p) { if (!X.projects.some(function (x) { return x.name === p.name; })) X.projects.push({ id: uid(), name: String(p.name || "Project").slice(0, 40), instructions: String(p.note || ""), files: [] }); });
    (d.imports || []).forEach(function (it) { const id = uid(); X.files.push({ id: id, name: String(it.name || "note"), size: String(it.text || "").length, created: Date.now(), kind: "text" }); fput(id, "--- " + it.name + " ---\n" + String(it.text || "")); });
  } catch (e) {}
  saveX();
}

/* ---------- helpers ---------- */
const ic = {
  /* 3.0.32 the drawer's own icons for Tweaks, Model Lab, Adapters and the prompts */
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
  plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5"/>', quote: '<path d="M5 6h14v10H9l-4 3z"/><path d="M9 10h6M9 13h4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>', plus: '<path d="M12 5v14M5 12h14"/>', send: '<path d="M5 12h13M13 6l6 6-6 6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  folder: '<path d="M3 7h6l2 2h10v10H3z"/>', doc: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>', mem: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>', lib: '<path d="M5 5h14M5 12h14M5 19h9"/>', term: '<path d="M4 6h16v12H4zM7 10l3 2-3 2M12 15h5"/>',
  core: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>', par: '<path d="M7 4v16M17 4v16M4 12h6M14 12h6"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/>', star: '<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z"/>',
  chip: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/>', desk: '<rect x="4" y="5" width="16" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6A7 7 0 0 0 19 12z"/>',
  img: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>', zip: '<path d="M6 3h12v18H6zM11 5h2M11 8h2M11 11h2M10 14h4v3h-4z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>', git: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 8v8M18 10c0 4-6 3-10 6"/>', hf: '<circle cx="12" cy="12" r="8"/><path d="M9 10h.01M15 10h.01M8.5 14c1.8 2 5.2 2 7 0"/>', bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', therm: '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/>', shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>', bat: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 11v2"/>', gpu: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h4v4H7zM14 10h3M14 14h3"/>', layers: '<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"/>', phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', ram: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 7v10M11 7v10M15 7v10M5 17v2M19 17v2"/>', play: '<path d="M8 5l11 7-11 7z"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>', trash: '<path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13"/>', fam: '<circle cx="12" cy="12" r="8"/><path d="M12 3v18M13.5 9.5 16 12l-2.5 2.5"/>', pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>'
};

/* the Meridian emblem (M + Earth, brand/README.md): the metal one; the flat one on the light theme */
const LOGO = '<img class="x-mark metal" src="img/meridian-emblem.webp" alt="" draggable="false">'
  + '<svg class="x-mark flat" viewBox="20 30 840 470" aria-hidden="true"><defs><clipPath id="xmhz"><rect x="0" y="0" width="880" height="478"/></clipPath></defs><g clip-path="url(#xmhz)"><circle cx="440" cy="905" r="530" fill="#173f8f"/><circle cx="440" cy="905" r="530" fill="none" stroke="#56adff" stroke-width="16"/></g><path fill="#13254a" d="M268 50 L440 236 L612 50 L840 478 L600 222 L440 352 L280 222 L40 478 Z"/><circle cx="440" cy="375" r="17" fill="#ffc35a"/></svg>';
window.mshellSettings = function () { drawerOpen = false; xsheet = "settings"; paint(); };
/* 2.3.2: Core commands run off the page thread (window.MeridianAsync); the page never waits for a shell command. */
const __ca = {}; let __caN = 0;
window.__coreAsync = function (id, r) { const f = __ca[id]; delete __ca[id]; if (f) try { f(r || { ok: 0 }); } catch (e) { } };
try { if (window.MeridianAsync) MeridianAsync.state(); } catch (e) { }
const gpuCache = { at: 0, busy: false, g: null };
/* ---------- Termux connect, same flow as Gaming and Parallel ---------- */
const BOND = "mkdir -p ~/.termux && grep -q '^allow-external-apps' ~/.termux/termux.properties 2>/dev/null && sed -i 's/^allow-external-apps.*/allow-external-apps=true/' ~/.termux/termux.properties || echo 'allow-external-apps=true' >> ~/.termux/termux.properties; termux-reload-settings";
let tc = { line: "", step: "", poll: 0 };
window.meridianLinked = function () { if (xsheet === "tconnect" || tc.step === "waiting") { if (tcLinked()) tcDone(); else { tc.step = "waiting"; paint(); } } };
document.addEventListener("mshell-termux", function (e) { if (e.detail && e.detail.state === "on" && (xsheet === "tconnect" || tc.step === "waiting")) tcDone(); else paint(); });

/* ---------- 2.4.2 shared library: lessons by tree branch, kept lessons, dictionary ---------- */
let LES = { list: null, busy: "", msg: "", open: "" };
document.addEventListener("click", function (ev) {
  const b = ev.target && ev.target.closest && ev.target.closest("[data-xles]"); if (!b) return;
  const v = b.getAttribute("data-xles").split("|"), k = v[0], arg = v.slice(1).join("|");
  if (busy && k !== "unkeep") { toast("Wait for the answer to finish"); return; }
  if (k === "load") lessonsLoad();
  else if (k === "keep") { const l = (LES.list || []).find(function (x) { return x.path === arg; }); if (l) { X.kept = (X.kept || []).concat([{ br: l.br, text: l.text.slice(0, 600), path: l.path }]); saveX(); LES.open = l.br; toast("Kept: comes back in branch " + l.br); paint(); } }
  else if (k === "unkeep") { X.kept.splice(Number(arg), 1); saveX(); paint(); }
  else if (k === "del") { if (!/^[\w.\/-]+\.md$/.test(arg) || /\.\./.test(arg)) return; termuxRun('rm -f "$HOME/meridian-library/lessons/' + arg + '"; echo DEL', 60).then(function () { LES.list = (LES.list || []).filter(function (x) { return x.path !== arg; }); paint(); }); }
  else if (k === "dinstall") {
    LES.busy = "dict"; paint();
    termuxRun('pkg install -y python >/dev/null 2>&1; pip install -U wn 2>&1 | tail -n 2\n(python3 -m wn download oewn:2024 || python3 -m wn download oewn) 2>&1 | tail -n 3\nmkdir -p $HOME/.meridian\npython3 -c "import wn; ws=wn.Wordnet(\'oewn:2024\') if any(l.id==\'oewn\' and l.version==\'2024\' for l in wn.lexicons()) else wn.Wordnet(\'oewn\'); print(\'DICTOK\', len(ws.words()))"', 2400).then(function (r) {
      LES.busy = ""; const o = String(r.out || ""), m = o.match(/DICTOK (\d+)/);
      if (m) { X.dict = true; saveX(); toast("Dictionary ready: " + Number(m[1]).toLocaleString() + " words"); }
      else toast("The dictionary did not install. " + o.split("\n").filter(Boolean).slice(-1)[0].slice(0, 90));
      paint();
    });
  }
  else if (k === "dtest") {
          const w = (window.prompt ? window.prompt("Word to look up") : "") || ""; if (!w.trim()) return;
    dictLookup(w.trim()).then(function (d) { if (!d) { toast("The dictionary is not installed"); paint(); return; } mfConfirm(dictText(d), { ok: "Close" }); });
  }
}, true);

/* Optional small-role protocols: 8081 classifies routing hints; 8082 formats only when the user explicitly requests a format.
   Deterministic routing remains authoritative and both roles are fail-open. */
const ROLE_CLASSIFY_TIMEOUT_MS = 2500, ROLE_FORMAT_TIMEOUT_MS = 12000, ROLE_CALL_MAX_CHARS = 1800;
const CLASSIFY_SYSTEM = "Classify the user's message for routing only. Return strict JSON: {\"intent\":\"smalltalk|question|task|code|diagnose|creative|research\",\"needs_card\":boolean,\"needs_web\":boolean,\"format\":\"none|steps|code|table|json\"}. Do not answer the user, invent details, or include markdown.";
const FORMAT_SYSTEM = "Reformat the supplied response only into the format explicitly requested by the user. Preserve all facts, caveats, commands, and uncertainty. Do not add, remove, correct, or invent content. Return only the reformatted response.";
const EXPLICIT_FORMAT_RX = /\b(format|formatted|formatting|as json|json format|as a table|in a table|bullet points|checklist|step[- ]by[- ]step|in steps|u tablicu|tablica|u json|u koracima|kao popis|lista)\b/i;

/* ---------- skill retrieval: the right cards go with each message ---------- */
const STOP = new Set("the and for with that this from what how why who are you your can could would should will about into have has had was were not but all any its our out use using just like make made get got does did done want need please give tell show also than then them they there their here when where which while more most some such very only over under after before again been being one two".split(" "));
let SKIDX = null;

/* ---------- web search: Brave (with a key) or DuckDuckGo lite, done by Chat ---------- */
const WEB_RX = /\b(search|google|look ?up|latest|newest|news|today|tonight|this week|current(ly)?|right now|price|cost of|weather|released?|who is|what happened|20[2-3]\d)\b/i;
let webOnce = false, webBusy = false;
/* 3.0.00 privacy: a turn that stays on the phone (a local model) never searches the web by itself. Only the owner's own
   words ("search", "look up", "google", "pretraži") or Web: on / Online when local fails send anything out. */
const WEB_ASKED = /\b(search|google|look ?up|on the web|online|internet|pretra[žz]i|potra[žz]i|guglaj|na webu|na internetu)\b/i;
/* 2.4.5: with no card, Chat searches for a task or a real question, never for small talk */
/* OPEN_RX: an opening hi / ok / thanks in front of the real message; GREET_RX (the mesh router's) is a whole-message greeting */
const OPEN_RX = /^(?:(?:hi|hello|hey|hiya|yo|ok|okay|so|well|thanks|thank you|thx|bok|hej|ej|hvala)\b[\s,!.:-]*)+/i;
const CHAT_RX = /^(how are you|how'?s it going|what'?s up|good (morning|night|evening|afternoon)|nice|cool|great|lol|kako si|kako ide|[sš]to ima|kaj ima|dobro jutro|dobar dan|laku no[ćc]|super|odli[čc]no)\b/i;
const ASK_RX = /^(what|who|whom|whose|which|when|where|why|how|is|are|was|were|do|does|did|can|could|should|will|would|explain|compare|define|list|[sš]to|[sš]ta|tko|ko|koji|koja|koje|kada|kad|gdje|za[sš]to|kako|koliko|je li|jel|da li|ima li|objasni|usporedi)\b/i;
const NEED_RX = /^\s*\**NEED_WEB\**\s*:\s*(.+)$/m, NEED_ALL = /^\s*\**NEED_WEB\**\s*:.*$/gm;
const NEED_HINT = "[If you need facts from the internet to answer, reply with only one line: NEED_WEB: <search words>]";
/* where learned cards are written: ~/meridian-library/learned through Chat's file bridge */
const LEARN_IO = { makeDir: function (d) { return MeridianPhone.makeDir(d); }, writeFile: function (f, t) { return MeridianPhone.writeFile(f, t); } };
const ENGINES = {
  ddg: { name: "DuckDuckGo", ready: function () { return true; }, run: function (q) { const h = webGet("https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q)); if (/^ERR/.test(h)) return { err: h }; return { items: parseDdgLite(h) }; } },
  brave: { name: "Brave", ready: function () { return !!X.braveKey; }, run: function (q) {
    const r = webGet("https://api.search.brave.com/res/v1/web/search?count=5&q=" + encodeURIComponent(q), "X-Subscription-Token", X.braveKey);
    if (/^ERR/.test(r)) return { err: r };
    return { items: ((JSON.parse(r).web || {}).results || []).slice(0, 5).map(function (x) { return { title: x.title, url: x.url, snip: stripHtml(x.description || "") }; }) };
  } },
  searx: { name: "SearXNG", ready: function () { return /^https?:\/\//.test(X.searxUrl || ""); }, run: function (q) {
    const r = webGet(String(X.searxUrl).replace(/\/+$/, "") + "/search?format=json&q=" + encodeURIComponent(q));
    if (/^ERR/.test(r)) return { err: r };
    return { items: (JSON.parse(r).results || []).slice(0, 5).map(function (x) { return { title: x.title, url: x.url, snip: stripHtml(x.content || "") }; }) };
  } },
  custom: { name: "Custom", ready: function () { return /^https?:\/\/.*\{q\}/.test(X.customUrl || ""); }, run: function (q) {
    const u = String(X.customUrl).replace("{q}", encodeURIComponent(q)); const h = webGet(u);
    if (/^ERR/.test(h)) return { err: h };
    let own = ""; try { own = new URL(u).hostname; } catch (e) {}
    return { items: parseLinks(h, own) };
  } }
};
const WEB_COPY = {
  en: { title: "Web search", intro: "Meridian Chat searches, reads the top two pages and sends them with your message, with the links. With no recipe card for a task or question, it answers from the web and saves what it learned as a learned card. Respects \"Block online unless a VPN\".", when: "When", auto: "Auto: live facts or no card", always: "Always", off: "Off", learned: "Learned cards",
    engine: "Search engine", custom: "Custom URL", searx: "SearXNG address", searxHint: "The instance must allow JSON results (format=json).", customUrl: "Search URL, {q} marks the question",
    saved: "(saved)", needed: "(needed)", optional: "(optional)", savedPaste: "Saved. Paste to replace", fallback: "If the chosen engine fails or finds nothing, Chat tries Brave (when a key is saved), then DuckDuckGo.",
    save: "Save", importEnv: "Import from Termux keys.env", removeBrave: "Remove Brave key", savedToast: "Web search saved",
    needUrl: "The custom URL must start with http and contain {q}", needSearx: "The SearXNG address must start with http" }
};   /* English only for now */
/* 3.0.00 the language of one message, the same rule as Core's LangText.looksCroatian: Croatian letters, or more Croatian
   words than English ones (at least 2); "i" and "u" count only in lower case, so English "I" is never Croatian */
const HR_WORDS_RX = /(^|[^\p{L}])(je|nije|ili|kako|što|sta|šta|može|moze|treba|kad|kada|samo|još|jos|ako|da|ne|na|za|sa|se|mi|ti|ovo|ono|imam|nemam|hoću|hocu|možeš|mozes|zašto|zasto|gdje|koji|koja|koje|daj|ajde|molim|hvala|kaj|sam|si|smo|ste|su|mogu|želim|zelim)(?=$|[^\p{L}])/giu;
const EN_WORDS_RX = /(^|[^\p{L}])(the|is|are|and|or|what|how|why|can|you|with|this|that|it|of|to|in|for|my|do|does|not|please|thanks|i|i'm|im|a|an|have|has|need|want|get|got|on|at|be|was|will|would|if|but|so|me|your|use|when|where|which|there|just|from|run|work|working|doesn't|don't|can't)(?=$|[^\p{L}'])/giu;
/* ---------- shared library: recipes made by the online builder ---------- */
let LIB = { manifest: null, items: [] }, LIBIDX = null, libBusy = "";
fget("__library__").then(function (v) { if (v && v.items) { LIB = v; LIBIDX = null; } });
const LESSON_RE = /^\s*[-*]?\s*\**LESSON\b[^:\n]{0,24}:\s*.+$/gmi;
/* ---------- offline English dictionary (Open English WordNet through the Python package "wn" in Termux) ---------- */
const DICT_PY = [
  'import sys', 'try:', '    import wn', 'except Exception:', '    print("NODICT"); sys.exit(0)', 'w = sys.argv[1].strip().lower()', 'ws = None',
  'for lex in ("oewn:2024", "oewn:2023", "oewn"):', '    try:', '        ws = wn.Wordnet(lex); break', '    except Exception:', '        pass',
  'if ws is None:', '    print("NODICT"); sys.exit(0)',
  'cands = [w]', 'for suf, rep in (("ies", "y"), ("es", ""), ("s", ""), ("ing", ""), ("ing", "e"), ("ed", ""), ("ed", "e"), ("er", ""), ("est", "")):',
  '    if w.endswith(suf) and len(w) > len(suf) + 2: cands.append(w[: -len(suf)] + rep)',
  'seen = 0', 'for c in cands:', '    ss = ws.synsets(c)', '    if not ss: continue', '    print("WORD|" + c)',
  '    for s in ss[:6]:', '        lem = [x for x in s.lemmas() if x.lower() != c][:5]', '        ex = (s.examples() or [""])[0]',
  '        print("SENSE|" + s.pos + "|" + (s.definition() or "") + "|" + ex + "|" + ", ".join(lem))', '        seen += 1', '    break',
  'if not seen: print("NOWORD")'
].join("\n");
/* 3.0.00 a phone-sized model: 8B or less (budgets for cards, learned cards, the router, Core's knowledge and examples) */
const SMALL_B = 8;
/* 3.0.00: a new mirror version (Core learned something) redraws the screen when Chat is idle */
if (window.MeridianMind) MeridianMind.onChange(function () { if (!busy) { try { paint(); } catch (e) {} } });
const TEACHER_RULES = "You are the teacher of a small local model on this phone. Answer the request below yourself, exactly as this assistant should have: "
  + "one ```termux block or one ```file block that does the job, and one or two short sentences. Your answer becomes a training example for the local "
  + "model, so do not mention the failed attempt, the teacher or these instructions in it.";
/* 2: in the background after a local answer; one request, nothing shown, a better answer kept for the slot */
let teacherBgBusy = false;
/* 3: Q&A items for one slot, in the library's form (knowledge/qa/qa_spec_v2.md), 10 per request */
const TEACHER_BRANCHES = { android: "5.6 Termux and Android Linux; 5.10 hardware diagnostics", llm: "5.4 edge AI and local LLMs (llama.cpp, GGUF, quantization)",
  net: "5.7 networking; 5.11 web, HTTP and REST APIs", "code-py": "5.1 or 5.3, every question about Python", "code-sh": "5.1 or 5.3, every question about shell and Bash",
  "code-web": "5.1 or 5.3, every question about JavaScript, TypeScript, HTML or CSS", "code-c": "5.1 or 5.3, every question about C or C++",
  "code-jvm": "5.1 or 5.3, every question about Kotlin or Java", "code-rust-go": "5.1 or 5.3, every question about Rust or Go",
  chat: "any branch of general knowledge (science, history, everyday how-to)" };
const TEACHER_ITEM_RULES = "Write question-and-answer items for an offline knowledge library, one JSON object per line, nothing else. Fields, all required:\n"
  + '{"id": "<the id prefix you are given>-<1 to 10>", "branch": "<branch number and name>", "kind": "fact|concept|howto|calc|trap", "question": "...", "also_asked": ["...", "..."], '
  + '"answer": "1-3 sentences", "answer_type": "exact|number|list|text", "key_facts": ["2 to 5 short facts (1 for exact)"], "wrong_answers": ["a common wrong answer"], '
  + '"number": null or {"value": n, "tolerance": t, "unit": "..."}, "source": {"url": "https://...", "title": "...", "quote": "1 to 25 words copied word for word from that page"}, '
  + '"card": {"title": "...", "steps": ["..."], "verify": "how to check it"}, "difficulty": 1-3, "time_sensitive": false, "as_of": "YYYY-MM", "card_id": null, "card_source": null}\n'
  + "Rules: every key fact must be supported by the source; cite only pages you actually opened and read, and copy the quote exactly (a checker opens the URL and "
  + "rejects the item when the quote is not on the page). If you cannot open pages, write fewer items, only those you are sure of, from official documentation. "
  + "One clear correct answer per question; real questions a person would ask; card under 800 characters; never write about an app called Meridian.";
window.teacherItems = teacherItems;
window.teacherItemSlots = Object.keys(TEACHER_BRANCHES);
window.teacherReady = function () { return !!teacherSeat(); };

/* ---------- Termux commands proposed by the model ---------- */
let meAuto = null, meChain = 0, meFromRun = false, buildAsk = null, meTainted = false;
/* 3.0.00: a command that reads the internet brings in text nobody checked; the command the model writes after it waits for a tap */
const ME_NET = /\b(curl|wget|git\s+(clone|pull|fetch)|pip3?\s+(install|download)|npm\s+(i|install)|pkg\s+(install|upgrade)|apt(-get)?\s+(install|upgrade)|lynx|w3m|aria2c|ssh|scp|nc)\b/i;
/* 3.0.00: files that hold keys, the shell's start-up, Termux's settings and the daily push script wait for a tap */
const ME_SENSITIVE = /(^|\/)\.[^\/]+(\/|$)|key|token|secret|passw|credential|learn_daily\.sh$/i;
/* 3.0.00 a ```file block: written to ~/.meridian/sandbox/<time>/, checked by its type, and copied over the target only if
   the check passes, after the old file is copied to ~/.meridian/backup/<time>/ (that copy is the undo). The content goes as
   base64, so no quoting in it can break the shell. A target outside the home folder waits for the owner's tap. */
const ME_CHECKS = {
  py: 'python3 -m py_compile "$F"', sh: 'bash -n "$F" && { command -v shellcheck >/dev/null 2>&1 && shellcheck -S error "$F" || true; }', bash: 'bash -n "$F"',
  js: 'node --check "$F"', mjs: 'node --check "$F"', json: 'python3 -m json.tool "$F" >/dev/null',
  c: 'clang -fsyntax-only "$F"', cpp: 'clang++ -fsyntax-only "$F"', kt: '', html: '', md: '', txt: ''
};
let xShown = null;
/* 3.0.00: "Ask a model" under a knowledge answer sends the same question once more, to a model this time */
let xForceModel = false;
/* 3.0.00 Me mode: the owner's message is the owner's permission. A ```termux block runs without a tap, except what
   cannot be undone (deleting, flashing, wiping, rebooting, force or main pushes, piping a download into a shell). */
const ME_HOLD = /(^|\n|[;&|(]|\b(then|do|else|xargs|exec|sudo|su\s+-c)\s)\s*(rm|rmdir|unlink|shred|truncate)(\s|$)|\bfind\b[^\n]*\s-(delete|exec\s+rm)\b|\bmv\b[^\n]*\/dev\/null|\bgit\s+(push|reset\s+--hard|clean\s+-\w*f)\b|\b(mkfs|fastboot|flash\w*|wipe|reboot|shutdown|poweroff)\b|\bdd\s+\S*of=|>\s*\/dev\/(block|sd)|\bgit\s+push\b[^\n]*(\s-f\b|--force|\bmain\b|\bmaster\b)|\b(curl|wget)\b[^|\n]*\|\s*(ba|z)?sh\b|\bchmod\s+-R\s+777\s+\/|\bpm\s+(uninstall|clear)\b|\bsu\b/i;
/* 3.0.32 Me mode runs by itself only commands that read: every simple command of the line must be on this list (with
   its own limits), and the line may not write anywhere (no > or >> except to /dev/null, no tee, no $( ) or backticks,
   no subshells). Anything else, including what the old hold list missed (\rm, /system/bin/rm, env rm, busybox rm,
   python -c, : > file, rsync --delete, git checkout -- .), waits for one tap. A denylist can never be complete. */
const ME_READ = { ls: 1, cat: 1, head: 1, tail: 1, wc: 1, grep: 1, egrep: 1, fgrep: 1, rg: 1, echo: 1, printf: 1, pwd: 1, cd: 1, which: 1, type: 1,
  file: 1, stat: 1, du: 1, df: 1, free: 1, uptime: 1, uname: 1, date: 1, whoami: 1, id: 1, ps: 1, pgrep: 1, nproc: 1, lscpu: 1,
  getprop: 1, sort: 1, uniq: 1, cut: 1, tr: 1, jq: 1, tree: 1, realpath: 1, readlink: 1, dirname: 1, basename: 1, md5sum: 1,
  sha1sum: 1, sha256sum: 1, cmp: 1, diff: 1, seq: 1, true: 1, sleep: 1, test: 1, "[": 1, mkdir: 1, ping: 1, nslookup: 1,
  "termux-info": 1, "termux-battery-status": 1, "termux-wifi-connectioninfo": 1, find: 1, git: 1, pkg: 1, apt: 1,
  dpkg: 1, pip: 1, pip3: 1, npm: 1, curl: 1, ip: 1, ss: 1, netstat: 1 };
const ME_SUB = {
  find: function (a) { return !a.some(function (x) { return /^-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/.test(x); }); },
  git: function (a) { return /^(status|log|diff|show|rev-parse|ls-files|blame|describe|shortlog|reflog)$/.test(a[0] || "") || (a[0] === "branch" && a.slice(1).every(function (x) { return /^(-a|-r|-v|-vv|--list|--show-current)$/.test(x); })) || (a[0] === "remote" && /^(-v)?$/.test(a.slice(1).join(" "))); },
  pkg: function (a) { return /^(list-installed|list-all|show|search|files)$/.test(a[0] || ""); },
  apt: function (a) { return /^(list|show|search|policy)$/.test(a[0] || ""); },
  dpkg: function (a) { return /^(-l|-L|-s|--list|--listfiles|--status)$/.test(a[0] || ""); },
  pip: function (a) { return /^(list|show|freeze|--version|-V)$/.test(a[0] || ""); },
  pip3: function (a) { return /^(list|show|freeze|--version|-V)$/.test(a[0] || ""); },
  npm: function (a) { return /^(ls|list|view|-v|--version)$/.test(a[0] || ""); },
  curl: function (a) { return !a.some(function (x) { return /^(-[a-zA-Z]*[oOTdFKu][a-zA-Z]*|--output|--remote-name\S*|--upload-file|--data\S*|--form\S*|--json|--config|--user|-X|--request)$/.test(x) || /^--?(output|data|form|upload|json|config)=/.test(x); }); },
  ip: function (a) { return /^(a|addr|address|r|route|link|-br|-4|-6)$/.test(a[0] || "") && !a.some(function (x) { return /^(add|del|delete|set|flush|change|replace)$/.test(x); }); },
  mkdir: function (a) { return a.length > 0; },
  ping: function (a) { return a.indexOf("-c") >= 0; },
  sleep: function (a) { return a.length === 1 && Number(a[0]) <= 30; }
};


/* ---------- 3.0.00 builds: a ```build <language> block asks Parallel to write, test and deliver a program, through Core ----------
   Any model (local or online) writes the block; Chat sends {kind: "codegen"} to Parallel's cmd port with MeridianBus.work
   (Core opens Parallel; the apps stay closed to keep memory free). Parallel answers on Chat's cmd port: codegen-progress as
   it moves, codegen-result with wake (Core brings Chat back) and release (Core closes Parallel again). The result comes back
   to the model like a command's output, and the answer that asked for the build gets its outcome (pass when the Sandbox ran
   the tests with exit 0). Me mode: the owner's message is the permission; otherwise the owner confirms. */
const BUILD_LANG = { python: "python", py: "python", bash: "bash", sh: "bash", shell: "bash", javascript: "javascript", js: "javascript", node: "javascript",
  typescript: "typescript", ts: "typescript", c: "c", cpp: "cpp", "c++": "cpp", go: "go", golang: "go", rust: "rust", rs: "rust", lua: "lua", ruby: "ruby", web: "web", webapp: "web", html: "web", app: "web" };
const BUILDS_KEY = "meridian-chat-builds";
try { if (window.MeridianBus) MeridianBus.subscribe("cmd.chat", buildInbox); } catch (e) { }
/* 3.0.00: a question from any app's Deck ("Ask Chat"): asked here, in a new turn of the open chat, through Chat's own
   system (Router, Context Engine, cards, the model); left waiting while Chat is busy */
/* 3.0.00: Meridian's voice (shared/web/meridian-voice.js). With "Speak answers" on, an answer is read once it is
   finished (nothing streaming, Chat not busy). Only answers that come after this page opened, each once; status lines
   (in italics, like "Parallel · writing and testing it…") are not read. */
let spokeAt = Date.now();
setInterval(function () { if (!document.hidden) speakAnswers(); }, 900);
try { if (window.MeridianBus) MeridianBus.subscribe("cmd.chat", askInbox); } catch (e) { }
document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(askInbox, 600); });
setTimeout(askInbox, 1500);
document.addEventListener("visibilitychange", function () { if (!document.hidden) buildInbox(); });
setTimeout(buildInbox, 1200);


let turnPayload = null; // {images:[dataURL], text:""} for the newest user message only
let meshTurnLevel = 0;

/* ---------- 2.5.0: a local answer runs in Meridian Core's work service ----------
   The same OpenAI-style request to llama-server, sent by Core (MeridianWork http), so closing Chat never kills it. The answer
   comes back through Core's shared data (work.chat), at once by change notice. Chat keeps a list of answers it is waiting for;
   one that finishes while Chat is closed is added to its chat when Chat is opened again. */
const coreWaits = {};
const CORE_PENDING = "m-core-pending";
try { if (window.MeridianBus) MeridianBus.subscribe("tlm.work.chat", function () { Object.keys(coreWaits).forEach(coreCheck); }); } catch (e) {}
try { if (window.MeridianBus) MeridianBus.subscribe("cmd.chat", function () { doctorResults(); }); } catch (e) {}
document.addEventListener("visibilitychange", function () { if (!document.hidden) doctorResults(); });
setTimeout(doctorResults, 800);
/* 3.0.00 which local models get Meridian's tools as real tool calls: those that picked the right tool with exact arguments in
   at least 80% of the Model Lab's tool test with 10 tools (Meridian's list has 3). Unmeasured or weaker models keep writing the
   blocks (```termux, ```file, ```build), which run the same way. */
const TOOLS_MIN = 80;
/* 3.0.00 this turn's route (the Intelligence Router) and whether the owner pressed Stop */
var turnRoute = null, userStop = false;   /* var: read by coreResult, which can run before this line during start-up */
/* 3.0.00 a maths or logic problem in words (numbers and a question of quantity, or "solve", "prove") thinks too: model cards
   recommend thinking mode for reasoning tasks, and a word problem is where a small model guesses without it */
const THINK_MATH_RX = /\b(solve|prove|equation|probability|how many|how much|how long|how far|average|ratio|percent(age)?|riješi|dokaži|jednadžb|vjerojatnost|koliko|prosjek|omjer|postot)/i;
/* 3.0.33 Seat 2 is Seat 1's backup (docs/ports.json models: chat is a chain 8080 -> 8081): when the Master on 8080 does
   not take the connection, the same turn goes once to Seat 2's model on 8081 with that model's own adapters and settings,
   and Chat says so. A server that answered with an error, or a turn the owner stopped, is not retried. */
const SEAT1_DOWN = /refused|failed to connect|couldn.t connect|unable to connect|no route to host|connection reset|ECONNREFUSED|not reachable/i;
document.addEventListener("visibilitychange", coreSweep);
setTimeout(coreSweep, 400);

/* ---------- v21 mesh: several local models, one answers per question ---------- */
const MESH_TAGS = ["chat", "fast", "vision", "code", "reasoning", "croatian", "writing"];
const LEVEL_NAMES = { 1: "1 · quick (hi, thanks)", 2: "2 · simple questions", 3: "3 · code and explanations", 4: "4 · hardest tasks" };
const JOB_NAMES = { en: { 1: "Talk", 2: "Quick questions", 3: "Code and reasoning", 4: "Hard thinking" } };
const JOB_HINT = { en: { 1: "hi, thanks, short chat", 2: "facts, short answers", 3: "code, files, explanations", 4: "long or complex work" } };
/* 3.0.32 the owner's measured S26 set (github.com/kukirin-ui/s26-llamacpp-tuning, RESULTS.md sections 5, 6, 7 and 10): on
   an Xclipse GPU (Samsung's Vulkan driver) flash attention cuts prompt reading about ten times once the chat holds 4K
   tokens (two small models measured: ~80 vs ~800 tok/s), whatever the ubatch, threads, llama.cpp version or KV place;
   with it off generation is about 24 % lower at 4K and the same with an empty chat. So on Xclipse, with the GPU in use, a
   model that has no flash attention setting of its own starts with it off, and its KV cache stays f16 (a quantized V cache
   needs flash attention; a quantized K alone was 3 to 6 times slower there). GPU layers, threads and cores are the
   owner's own and are never set from here. Any phone's GPU name: the speed test's vulkaninfo, else the WebView's WebGL. */
let GPU_NAME = null;
const CODE_RX = /```|\b(error|exception|traceback|stack ?trace|segfault|npm|pip|pkg|apt|gradle|kotlin|java|python|bash|shell|termux|adb|smali|apk|json|regex|sql|function|class|import|compile|build|bug|debug|script|code|kod|greška|greske|skript|naredb)/i;
const REASON_RX = /\b(why|prove|calculate|solve|math|equation|logic|compare|analy[sz]|explain|plan|strategy|zašto|dokaži|izračunaj|riješi|matemati|jednadžb|logik|usporedi|analiz|objasni|strategij)|\d\s*[-+*\/^=]\s*\d/i;
const CRO_RX = /[čćžšđČĆŽŠĐ]|\b(je|što|sto|kako|zašto|gdje|može|mozes|možeš|molim|hvala|nisam|imam|treba|jesi|reci|napiši|napisi)\b/i;
/* v23 router: every model has a level (1 tiny … 4 strongest). Each question gets a difficulty;
   the smallest switched-on model that is strong enough answers. A weak answer moves up a level. */
const GREET_RX = /^\s*(hi|hello|hey|yo|hej|bok|ćao|cao|zdravo|pozdrav|thanks|thank you|hvala|ok|okay|good (morning|evening|night)|dobro jutro|dobar dan|laku noć|kako si|how are you|what's up|sup)\b[\s!?.,]*$/i;
const HARD_RX = /\b(kernel|compile|cross.?compil|toolchain|bootloader|firmware|rom|architect|design (a|an|the)|prove|derive|optimi[sz]|refactor|algorithm|reverse.?engineer|exploit|security audit|strategy|business plan|step.by.step|in detail|detailed|thesis|essay|research|kompajl|izgradi|detaljno|korak po korak|arhitektur|strategij|optimiz)/i;
/* Meridian model servers (docs/ports.json models, 3.0.30): 8080 primary Seat (Chat's main model); 8081 helper (classify and
   help); 8082 judge (format and judge); 8083 NullCloud's own model. Every server takes a model of any size (the owner's
   choice). The primary Seat on 8080 is model-agnostic and remains optional; 8081/8082 stay optional as well.
   Other apps never name these ports: they send a job and Core's ModelGate picks the server.
   The local pipeline routing: line 1 (primary on 8080) answers, line 2 (8081) handles its existing auxiliary turn.
   Hard-turn text: code, long or step-by-step messages and files (meshNeed 3
   or more). Line 2 is started once and stays up beside line 1, so a hard turn never swaps a model in and out of 8080 (a
   reload costs seconds to minutes). No line 2 picked, or line 2 not bigger than line 1: everything stays on line 1, as before.
   No line 3 in Chat. */
let turnLine2 = null, turnLine1 = null;
const WEAK_RX = /\bESCALATE\b|\bI (do not|don't) know\b|\bI('m| am) not sure\b|\bI can(no|')t (help|answer|do that)\b|\bnisam siguran\b|\bne znam\b|\bnemam informacij/i;
/* llama-server's own options beyond the usual ones (Tweaks page, "Advanced"): each key is checked against its pattern and
   turned into exactly one flag; anything else is ignored */
/* 3.0.37 Tweaks › llama.cpp › Advanced: the options merged by what they do (about 18 in all). Keep in RAM is mlock + mmap,
   MoE experts is moe + ncmoe, Chats on disk is slots + slotcap, Scheduling is prio + poll + cpustrict, Sampling is a
   profile over temp, top-k, top-p and min-p, Longer context is one YaRN factor. The rest went: Extra flags takes any
   llama-server option; the cores are Cores (taskset), never a second CPU mask. */
const ADV_KEYS = ["mlock", "mmap", "ncmoe", "moe", "prio", "poll", "cpustrict", "cram", "slots", "slotcap", "temp", "topk", "topp", "minp",
  "tb", "ropes", "spec", "dmax"];
const SPEC_KEYS = ["spec", "dmax"], MEM_KEYS = ["cram", "slots", "slotcap", "moe"];
const ADV_FLAGS = {
  /* mlock and mmap are one flag upstream now (-lm/--load-mode, common/arg.cpp); meshOpts builds it (loadMode) */
  mlock: [/^on$/, function () { return ""; }], mmap: [/^off$/, function () { return ""; }],
  ncmoe: [/^\d{1,3}$/, function (v) { return "--n-cpu-moe " + v; }], prio: [/^[0-3]$/, function (v) { return "--prio " + v; }],
  poll: [/^\d{1,3}$/, function (v) { return "--poll " + Math.min(100, Number(v)); }], cpustrict: [/^on$/, function () { return "--cpu-strict 1"; }],
  temp: [/^\d(\.\d{1,2})?$/, function (v) { return "--temp " + v; }], topk: [/^\d{1,3}$/, function (v) { return "--top-k " + v; }],
  topp: [/^(0(\.\d{1,3})?|1(\.0+)?)$/, function (v) { return "--top-p " + v; }], minp: [/^(0(\.\d{1,3})?|1(\.0+)?)$/, function (v) { return "--min-p " + v; }],
  /* upstream renamed --draft-max to --spec-draft-n-max (the old name now stops the server); specOpts builds both */
  dmax: [/^\d{1,2}$/, function (v) { return "--spec-draft-n-max " + v; }], spec: [/^(auto|mtp|ngram|draft|off)$/, function (v) { return v; }],
  cram: [/^-?\d{1,5}$/, function (v) { return "--cache-ram " + v; }], slots: [/^(on|off)$/, function (v) { return v; }],
  slotcap: [/^\d{2,5}$/, function (v) { return v; }], moe: [/^(auto|off)$/, function (v) { return v; }],
  tb: [/^\d{1,2}$/, function (v) { return "-tb " + v; }],
  /* Longer context: YaRN stretches the model's trained context 2 or 4 times */
  ropes: [/^[24]$/, function (v) { return "--rope-scaling yarn --rope-scale " + v; }]
};
const ADV_GONE = ["creuse", "nkvo", "rep", "pres", "freq", "seed", "miro", "typ", "xtc", "dry", "thttp", "dev", "nopoff", "ot", "kvu", "swafull", "ropefb", "ropefs", "ngn", "ngm", "draft", "cpumask"];
/* 3.0.00 the draft model's own settings (docs/speculative.md, common/arg.cpp): it runs where the main model runs (all
   layers on the GPU with it, none on CPU only: -ngld), on the same threads and cores (-td, -tbd, -Cd), with the same KV
   cache type (-ctkd/-ctvd, never lower), and stops a draft at the first token it is less than 75% sure of
   (--spec-draft-p-min 0.75, llama.cpp's own default in common/common.h, e.g. b6000, before the refactor in PR #22397;
   upstream's default is now 0, which drafts the full --spec-draft-n-max every step and wastes CPU on a phone). */
const DRAFT_PMIN = "0.75";
/* 3.0.00 the thinking flags of the start script, newest first; the script steps down only when the server names the flag.
   Off: -rea off (the current switch), else --reasoning-budget 0 (immediate end), else the template switch. On: a budget,
   so a thinking turn ends (llama-server: --reasoning-budget N, N>0 is a token budget); an older build gets no flag (the
   request's max_tokens still caps it). tools/server/README.md and common/arg.cpp, llama.cpp (MIT). */
const THINK_BUDGET = 1024;
/* 2.6.7: the model that answers (and fixes) listens on 8080; the pipeline's reader is a second llama-server on 8081 */
const MAIN_PORT = 8080;
/* o (optional): { port, tu, log, kill, noMm } - the reader passes its own port, settings and log; the main model keeps
   the old behaviour (stop every llama-server first) unless a reader is running, then only the one on 8080 stops */
/* ---------- 3.0.00 LoRA adapters: one base model, an adapter per job, picked per request ----------
   A file named <base file name without .gguf and quant>.<slot>.lora.gguf in the models folders belongs to that base.
   llama-server loads every adapter of the base with --lora-init-without-apply (all at scale 0, so a request without a
   "lora" field is the plain base) and each request names the one it wants. If the adapters do not load (wrong base, bad
   file), the server starts without them and says so: the model never stays down because of an adapter. */
/* the 14 slots (one job or one or two subjects each) live in shared/web/meridian-adapters.js */
const ADAPTER_SLOTS = (window.MeridianAdapters && MeridianAdapters.SLOTS) || {};
/* 3.0.00 the working set: llama-server cannot add an adapter to a running server (POST /lora-adapters only sets scales),
   and one turn uses one adapter, so a start loads at most ADAPTER_MAX of the base's adapters, not all 14 (13 f16 files
   were about 1 GB next to two models). Which ones: Chat's own "chat" adapter, then the slots used most recently by any
   app: Chat's turns (X.mesh.adUse) and the other apps' requests logged in Core (evr.adapter). When Parallel is the one at
   work its code and shell slots are the recent ones; when only Chat is, Chat's. A slot a turn needs but the server does
   not have is swapped in when the model is idle (adapterSwapLater), never in the middle of an answer. */
const ADAPTER_MAX = 4;
let adSwapAt = 0;
let curRole = "chat";
/* training data: every answer with its job and, for commands and files, how it ended (pass = exit 0 or check passed).
   Last 500 kept; Instructions › Export training data writes them as chat-format JSONL per job to Download/meridian-train. */
const TRAIN_KEY = "meridian-train";
/* 3.0.39 fix: one Termux slot, many callers: every job gets a number and a caller reads and stops only its own.
   Before, a caller waiting for its job read whatever job was in the slot. When its own job had ended and another caller's
   had started, it waited on that one and at its own time limit stopped it: SIGTERM, "exit 143" on loads, the search model
   and builds, and "Termux is still running another job" while the slot was taken by short reads. The bridge's startJob is
   wrapped once (like the Watch does) so that every start is counted, whoever makes it; a job's answer is kept by its
   number from the moment it ends until its caller reads it. */
const JOBS = { seq: 0, cur: 0, done: {}, label: {}, t0: {}, quiet: {} };
/* the models loading in the background now: {port, t0} (the pill shows them) */
const starting = [];
(function armJobs() {
  /* the mark is on the page, not on the bridge: a bridge answers any property (as mshell.js keeps its own) */
  const P = window.MeridianPhone; if (!P || window.__meridianJobsArmed === P || typeof P.startJob !== "function") return;
  const start = P.startJob.bind(P); window.__meridianJobsArmed = P;
  P.startJob = function (script) {
    if (JOBS.cur && !JOBS.done[JOBS.cur]) jobPeek();   /* the last job's answer is kept before a new job replaces it */
    const r = start.apply(null, arguments);
    if (String(r) === "ok" || String(r) === "open") { JOBS.cur = ++JOBS.seq; JOBS.t0[JOBS.cur] = Date.now(); JOBS.label[JOBS.cur] = jobLabel(script); jobShow(); }
    return r;
  };
})();
/* the pill: what Termux is doing now and for how long, so a tap that has to wait is never silent */
let jobPillT = 0;
/* read the real size of models that were not read yet, one at a time, when Termux is free */
let autoSizing = false;
/* 3.0.32 Free RAM: background apps are stopped one by one, but never the Meridian family (its pages and Core's work keep
   running), Termux (the models) or the keyboard. "am kill-all" also ended the family's own pages in the background. */
const FREE_RAM_CMD = "K=$(settings get secure default_input_method 2>/dev/null | cut -d/ -f1); for p in $(pm list packages -3 2>/dev/null | cut -d: -f2); do case \"$p\" in com.meridian.*|com.termux*|\"$K\") ;; *) am kill \"$p\" 2>/dev/null;; esac; done; echo ok";
const ROLES = { helper: { port: rolePort("helper", 8081), log: "~/.meridian/llama-helper.log", title: "Helper · classify and help · any size", n: 2 }, judge: { port: rolePort("judge", 8082), log: "~/.meridian/llama-judge.log", title: "Judge · format and judge · any size", n: 3 } };
const ROLE_KEYS = ["helper", "judge"];
const IDLE_WATCH = '#!/data/data/com.termux/files/usr/bin/sh\n'
  + '# written by Meridian Chat (Tweaks › Framework): stops the llama-server on port $1 after its idle minutes without a request\n'
  + '# (~/.meridian/ports/$1/idle, read every minute; 0 = never). $2 is its log: every request is a "POST /" line there.\n'
  + 'P="$1"; L="$2"; D="$HOME/.meridian/ports/$P"; mkdir -p "$D"\n'
  + 'O=$(cat "$D/watch.pid" 2>/dev/null); [ -n "$O" ] && [ "$O" != "$$" ] && kill -0 "$O" 2>/dev/null && exit 0\n'
  + 'echo $$ > "$D/watch.pid"; last=-1; quiet=0\n'
  + 'while sleep "${MERIDIAN_WATCH_S:-60}"; do\n'
  + '  S=""; for p in $(pgrep -x llama-server); do tr "\\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q -- "--port $P " && S=$p; done\n'
  + '  [ -z "$S" ] && break\n'
  + '  I=$(cat "$D/idle" 2>/dev/null); case "$I" in ""|*[!0-9]*) I=0;; esac\n'
  + '  n=$(grep -c "POST /" "$L" 2>/dev/null); [ -n "$n" ] || n=0\n'
  + '  if [ "$I" = 0 ] || [ "$n" != "$last" ]; then last=$n; quiet=0; continue; fi\n'
  + '  curl -s -m 2 "http://127.0.0.1:$P/slots" 2>/dev/null | grep -q \'"is_processing":true\' && { quiet=0; continue; }\n'
  + '  quiet=$((quiet + 1))\n'
  + '  [ "$quiet" -ge "$I" ] && { kill "$S"; echo "$(date "+%F %T") port $P slept after $I idle minutes" >> "$D/sleep.log"; break; }\n'
  + 'done\n'
  + 'rm -f "$D/watch.pid"\n';
/* 3.0.39 a model starts detached: start.sh runs in the background and writes start.out, so the one Termux job slot stays
   free and the port's window reads the server's log live while the model loads (like a build). Short reads follow
   start.out until the script ends; the result is the script's whole output, as a job's was. */
let startReads = 0;
/* after a seat or a setting changed: each port's start.sh is written again (one short job per port, when Termux is free),
   so Core wakes it with what the owner set now */
let fwSyncT = 0;
let roleBusy = "";
/* ---------- 2.4.5: old built-in entries, real context, prompt fit, errors ---------- */
/* ids of the three models that 2.1-2.4 put in the list by themselves; dropped when their file is not on the phone */
const OLD_BUILTIN = ["q4", "q9", "g4"];
setTimeout(dropOldBuiltins, 2500);
let lastFit = null, lastBrief = "";
const TPL_RX = /roles must alternate|system role|system message|raise_exception|conversation roles|chat template|jinja/i;
let meshTileOpen = "";

/* ---------- how Chat answers: chosen by you on the Phone page (phone-page.js), nothing loads before ---------- */
let pickSend = false;

/* ---------- Fit check: will this model run here, at this context? Estimated vs tested on this phone ---------- */
const FIT_KEY = "m-fit-tested", CTXS = [2048, 4096, 8192];
const KVB = { f16: 2, q8_0: 34 / 32, q4_0: 18 / 32 };
/* parameters in billions: the size label inside the file, else counted from its shapes, else from the file size and quant */
var BPW = [[/IQ1_S/i, 1.6], [/IQ1_M/i, 1.8], [/IQ2_XXS/i, 2.1], [/IQ2_XS/i, 2.3], [/IQ2_S|IQ2_M/i, 2.6], [/Q2_K/i, 3.0], [/IQ3_XXS/i, 3.1], [/IQ3_XS|IQ3_S|IQ3_M/i, 3.5], [/Q3_K_S/i, 3.5], [/Q3_K_M/i, 3.9], [/Q3_K_L/i, 4.3], [/IQ4_XS/i, 4.3], [/IQ4_NL|Q4_0/i, 4.55], [/Q4_K_S|Q4_1/i, 4.6], [/Q4_K_M/i, 4.9], [/Q5_0|Q5_K_S/i, 5.55], [/Q5_K_M|Q5_1/i, 5.7], [/Q6_K/i, 6.6], [/Q8_0/i, 8.5], [/BF16|F16|FP16/i, 16], [/F32/i, 32]];
/* ---- speed test run: one at a time (llama-bench needs the whole phone, so every llama-server stops first, the reader
   too). tu: the settings to test with, role "reader" when the reader's own settings are tested. Resolves when stored. */
let benchBusy = "";
/* each entry: English and Croatian [title, text]; cores: add this phone's core layout; layers: add the model's layer count */
const HELP = {
  backend: { en: ["Backend", '<p><b>GPU</b>: all layers on the GPU (Vulkan). Usually fastest for small models.</p><p><b>CPU only</b>: no GPU (-ngl 0). Safe when Vulkan crashes.</p><p><b>CPU + GPU</b>: whole layers split. The last N layers (your <b>GPU layers</b>) run on the GPU, the first ones on the CPU. The card says how many of the model&#39;s layers go where.</p><p><b>GPU + CPU (feed-forward on CPU)</b>: every layer runs on the GPU, but each layer&#39;s feed-forward weights (most of the file) stay on the CPU (<code>-ot ffn_=CPU</code>). The GPU does attention, the part that grows with a long chat.</p><p><b>GPU + CPU (attention on CPU)</b>: the reverse (<code>-ot attn_=CPU</code>): feed-forward on the GPU, attention on the CPU. Try both with Speed test: which wins depends on the model and the phone.</p><p><b>Auto</b>: tries GPU, falls back to CPU if it fails. For beginners.</p>'] },
  threads: { cores: true, en: ["Threads (-t)", '<p>How many CPU threads llama uses. Type one number, e.g. <code>3</code>.</p><p>Rule: use the same number as the cores you pin in <b>CPU cores</b> (6-8 is 3 cores → <code>3</code>). More threads than cores is slower.</p>'] },
  cores: { cores: true, en: ["CPU cores (taskset -c)", '<p>Which cores llama may run on. Empty = all cores.</p><p>Write a range or a list: <code>6-8</code>, <code>4-7</code>, <code>2,3,6</code>. Core numbers start at 0.</p><p>Pin to the fast cores and set <b>Threads</b> to how many you picked. Slow (efficiency) cores pull the speed down.</p><p class="x-muted">Uses <code>taskset</code> (pkg install util-linux). Not every phone is the same: the list below is read from this phone.</p>'] },
  ngl: { layers: true, en: ["GPU layers (-ngl)", '<p>How many model layers go to the GPU.</p><p><b>GPU</b>: leave 99 (all). <b>CPU only</b>: ignored (0). <b>CPU + GPU</b>: type a part, e.g. <code>14</code> of 28. Empty or 99 there = half.</p><p>More layers on the GPU = less CPU work but more GPU memory. If loading fails, lower it.</p>'] },
  ctx: { en: ["Context (-c)", '<p>How many tokens the model keeps in mind (your messages + its answers). E.g. <code>4096</code>, <code>8192</code>.</p><p>Bigger needs more RAM. The Memory check page shows what fits.</p>'] },
  b: { en: ["Batch (-b)", '<p>Tokens read per step when the prompt is processed. Empty = llama default (2048). Smaller, e.g. <code>512</code>, saves RAM.</p>'] },
  ub: { en: ["Micro batch (-ub)", '<p>Physical batch size, must be ≤ Batch. Empty = default (512). Try <code>256</code> or <code>128</code> if the GPU runs out of memory.</p>'] },
  n: { en: ["Max reply (-n)", '<p>Longest answer in tokens. Empty = no limit. E.g. <code>512</code> keeps replies short.</p>'] },
  fa: { en: ["Flash attention (-fa)", '<p>Faster attention, less memory. <b>Auto</b> lets llama decide. Needed for q8_0/q4_0 KV cache. Turn <b>Off</b> if the model fails to load on the GPU.</p><p>On an Xclipse GPU (Galaxy S26 and its family) it starts <b>Off</b> unless you choose: measured on the S26, with 4K tokens in the chat it read the prompt about ten times slower with it on, for about a quarter more generation speed.</p>'] },
  ctk: { en: ["KV cache (-ctk/-ctv)", '<p>How the context memory is stored. <b>f16</b> is default. <b>q8_0</b> halves it, <b>q4_0</b> quarters it, with a small quality loss. Q8/Q4 usually need flash attention on.</p>'] },
  extra: { en: ["Extra flags", '<p>Any other llama-server flags, typed as in Termux, e.g. <code>--temp 0.6 --top-k 20</code>.</p><p>For core pinning use the <b>CPU cores</b> field, not here.</p>'] }
};
document.addEventListener("click", function (e) {
  const b = e.target && e.target.closest && e.target.closest("[data-xhelp]"); if (!b) return;
  e.preventDefault(); e.stopPropagation(); const v = b.getAttribute("data-xhelp").split("|"); showHelp(v[0], v[1]);
}, true);
let fitUi = { ctk: "", busy: "", msg: "" };
let specBusy = false;
let sweepBusy = false;
const TEXT_EXT = /\.(txt|md|markdown|json|jsonl|yaml|yml|toml|ini|cfg|conf|log|csv|tsv|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|kt|kts|java|c|cc|cpp|h|hpp|rs|go|rb|php|sh|bash|zsh|fish|sql|gradle|properties|swift|dart|lua|r|m|cs|vue|svelte|env|gitignore|dockerfile|makefile|cmake|bat|ps1|smali|aidl|pro)$/i;
let xattachTarget = "";
let pendingFacts = "";
window.__meridianEvent = function (ev) {
  if (!ev || !ev.type) return;
  if (ev.type === "attach-picked") { onPicked(ev); return; }
  if(ev.type==="agent-status" && live && live.id===ev.id){ live.status=ev.text||""; paintLive(); }
  else if(ev.type==="agent-token" && live && live.id===ev.id){ live.text += ev.text||""; paintLive(); }
  else if(ev.type==="agent-done"){ const p=pending[ev.id]; delete pending[ev.id]; if(p) p.resolve(ev.result||{ok:false,message:"no result"}); }
  else if(ev.type==="hf-search"){ hfUi.busy=false; hfUi.msg=ev.ok?"":(ev.message||"Search failed"); hfUi.repos=ev.ok?(ev.repos||[]):hfUi.repos; hfRepaint(); }
  else if(ev.type==="hf-files"){ hfUi.busy=false; if(ev.ok){ hfUi.repo=ev.repo; hfUi.files=ev.files||[]; hfUi.msg=""; } else hfUi.msg=ev.message||"Could not list files"; hfRepaint(); }
};

/* ---------- voice ---------- */
window.meridianMesh = window.meridianMesh || {};
let voiceBase = "";
/* 3.0.15: the phone's speech service (Android's SpeechRecognizer) is tried first, as before; when it gives no word within
   6 s (none on the phone, turned off, or it ended silently: then the button only showed "Listening…"), Chat hands the
   microphone to Aurora's ears in Core (MeridianVoice: one engine for the family), and says so. */
let voiceHeard = false, voiceT = 0, voiceCore = false;
window.meridianMesh.onSpeech = function (text, fin) {
  if (!listening || voiceCore) return;
  voiceHeard = true;
  const t = String(text || "");
  draft = (voiceBase ? voiceBase + " " : "") + t;
  if (fin) voiceBase = draft;
  const ta = document.getElementById("draft"); if (ta) ta.value = draft;
};
let brainLast = "";
setInterval(function () { if (!document.hidden) brainSync(); }, 4000);
setTimeout(brainSync, 300);

/* "open NullCloud", "otvori nullcloud", "nullcloud recept https://…", "spoji me s NullCloudom" … */
const NC_ACTIONS = [
  ["recipe", /recep|recipe/i], ["bullets", /bullet|natuknic/i], ["keypoints", /key ?points?|klju[čc]n/i],
  ["howto", /how.?to|upute|korak/i], ["facts", /fact|[čc]injenic|knowledge|znanj/i], ["about", /what.{0,10}about|o [čc]emu/i],
  ["translate", /translat|prevedi|prijevod/i], ["eli5", /eli5|simple|jednostavn/i], ["claims", /claim|tvrdnj/i], ["summary", /summar|sa[žz]m|sa[žz]etak/i]
];
document.addEventListener("click", function (ev) {
  const b = ev.target && ev.target.closest && ev.target.closest("[data-xruncmd]"); if (!b) return;
  ev.preventDefault(); ev.stopPropagation(); runProposed(b.getAttribute("data-xruncmd"));
}, true);

/* ---------- go ---------- */
try { refreshKeyFlag(); paint(); mFamilyPrefsPull(); if (window.MeridianBoot) { MeridianBoot.mark("chat ready"); MeridianBoot.state = "ready"; } }
catch (e) { if (window.MeridianBoot) { MeridianBoot.state = "failed"; MeridianBoot.errors.push(String(e && e.message || e).slice(0, 200)); } throw e; }

/* links from the shared About and Licenses pages open through this app's own bridge */
document.addEventListener("mfam-open", function (e) { try { MeridianPhone.open(String(e.detail.url)); e.preventDefault(); } catch (er) {} });
