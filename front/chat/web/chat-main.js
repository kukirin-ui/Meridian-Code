/* The page's state, data and start-up; loaded last (moved from the old apps/chat/web/chat.js; edited here from now on). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("app.settings", function () { return window.mshellSettings; });
MeridianPage.provide("chat.teacherItemSlots", function () { return window.teacherItemSlots; });
MeridianPage.provide("chat.teacherReady", function () { return window.teacherReady; });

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
if(!cfg.models || typeof cfg.models!=="object") cfg.models={};
if(!PROVIDERS.some(p=>p.id===cfg.provider)) cfg.provider="groq";
if(cfg.model && !cfg.models[cfg.provider]) cfg.models[cfg.provider]=cfg.model;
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

const X_FRESH = (function () { try { return !localStorage.getItem(X_KEY); } catch (e) { return false; } })();   /* a new install: nothing saved yet */
if (!X.v19) { X.v19 = true; X.skills = { code: true, graphics: true, understanding: true, revenue: true }; X.web = X.web || "auto"; X.icm = false; try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {} }
if (!X.v236) { X.v236 = true; X.skills = {}; for (let b = 1; b <= 13; b++) X.skills[b] = true; try { localStorage.setItem(X_KEY, JSON.stringify(X)); } catch (e) {} }
/* 2.4.2: the master cards from one-tree.js are skill cards too */
try { const OC = (window.ONE_TREE || {}).cards || {}; window.SKILL_CARDS = window.SKILL_CARDS || {}; Object.keys(OC).forEach(function (id) { if (!window.SKILL_CARDS[id]) window.SKILL_CARDS[id] = { t: "master", title: OC[id].title, body: OC[id].body }; }); } catch (e) {}
if (!X.kept) X.kept = [];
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
    cfg.activeSeat = "localqwen"; if (MAIN_PORT >= 1024 && MAIN_PORT <= 65535) cfg.baseUrl = "http://127.0.0.1:" + MAIN_PORT + "/v1"; saveCfg(cfg);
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
    if (moved) { if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || "") && MAIN_PORT >= 1024 && MAIN_PORT <= 65535) cfg.baseUrl = "http://127.0.0.1:" + MAIN_PORT + "/v1"; saveCfg(cfg); }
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
let drawerOpen = false, xsearch = "";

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

/* the header mark: Chat's own icon, from the one shared place (front/theme meridian-frame.js MeridianFrame.mark, I7) */
const LOGO = window.MeridianFrame && MeridianFrame.mark ? MeridianFrame.mark("chat", "x-mark") : "";
window.mshellSettings = function () { drawerOpen = false; xsheet = "settings"; paint(); };
try { if (window.MeridianAsync) MeridianAsync.state(); } catch (e) { }
window.meridianLinked = function () { if (xsheet === "tconnect" || tc.step === "waiting") { if (tcLinked()) tcDone(); else { tc.step = "waiting"; paint(); } } };
document.addEventListener("mshell-termux", function (e) { if (e.detail && e.detail.state === "on" && (xsheet === "tconnect" || tc.step === "waiting")) tcDone(); else paint(); });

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

fget("__library__").then(function (v) { if (v && v.items) { LIB = v; } });
/* 3.0.00: a new mirror version (Core learned something) redraws the screen when Chat is idle */
if (window.MeridianMind) MeridianMind.onChange(function () { if (!busy) { try { paint(); } catch (e) {} } });
window.teacherItems = teacherItems;
window.teacherItemSlots = Object.keys(TEACHER_BRANCHES);
window.teacherReady = function () { return !!teacherSeat(); };

try { if (window.MeridianBus) MeridianBus.subscribe("cmd.chat", buildInbox); } catch (e) { }
window.MeridianClock.every(1, function () { speakAnswers(); }, { name: "chat.speak" });
try { if (window.MeridianBus) MeridianBus.subscribe("cmd.chat", askInbox); } catch (e) { }
document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(askInbox, 600); });
setTimeout(askInbox, 1500);
document.addEventListener("visibilitychange", function () { if (!document.hidden) buildInbox(); });
setTimeout(buildInbox, 1200);

try { if (window.MeridianBus) MeridianBus.subscribe("cmd.chat", function () { doctorResults(); }); } catch (e) {}
document.addEventListener("visibilitychange", function () { if (!document.hidden) doctorResults(); });
setTimeout(doctorResults, 800);
document.addEventListener("visibilitychange", coreSweep);
setTimeout(coreSweep, 400);

/* the models stand where Core's arrangement puts them (chat-kit, seatsFromCore): asked once Core answers, and after Find models */
function seatsAsk() {
  if (!window.MeridianEngines || !X.mesh || !(X.mesh.models || []).length) return Promise.resolve([]);
  return MeridianEngines.ask("models", "state", {}).then(function (r) {
    const put = seatsFromCore(r && r.output && r.output.ports);
    if (put.length && !busy) paint();
    return put;
  }, function () { return []; });
}
chatOn("scanned", seatsAsk);
chatOn("words", paintLive);   /* the model writes: its words so far (engine/answer) */
setTimeout(seatsAsk, 1800);

/* ---------- v21 mesh: several local models, one answers per question ---------- */
const MESH_TAGS = ["chat", "fast", "vision", "code", "reasoning", "croatian", "writing"];
const LEVEL_NAMES = { 1: "1 · quick (hi, thanks)", 2: "2 · simple questions", 3: "3 · code and explanations", 4: "4 · hardest tasks" };
const CRO_RX = /[čćžšđČĆŽŠĐ]|\b(je|što|sto|kako|zašto|gdje|može|mozes|možeš|molim|hvala|nisam|imam|treba|jesi|reci|napiši|napisi)\b/i;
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
setTimeout(dropOldBuiltins, 2500);

const KVB = { f16: 2, q8_0: 34 / 32, q4_0: 18 / 32 };
document.addEventListener("click", function (e) {
  const b = e.target && e.target.closest && e.target.closest("[data-xhelp]"); if (!b) return;
  e.preventDefault(); e.stopPropagation(); const v = b.getAttribute("data-xhelp").split("|"); showHelp(v[0], v[1]);
}, true);
window.__meridianEvent = function (ev) {
  if (!ev || !ev.type) return;
  if (ev.type === "attach-picked") { onPicked(ev); return; }
  if (ev.type === "share-text") { onShared(ev); return; }
  if(ev.type==="agent-status" && live && live.id===ev.id){ live.status=ev.text||""; paintLive(); }
  else if(ev.type==="agent-token" && live && live.id===ev.id){ live.text += ev.text||""; paintLive(); }
  else if(ev.type==="agent-done"){ const p=pending[ev.id]; delete pending[ev.id]; if(p){ if(p.timer) clearTimeout(p.timer); p.resolve(ev.result||{ok:false,message:"no result"}); } }
  else if(ev.type==="hf-search"){ hfUi.busy=false; hfUi.msg=ev.ok?"":(ev.message||"Search failed"); hfUi.repos=ev.ok?(ev.repos||[]):hfUi.repos; hfRepaint(); }
  else if(ev.type==="hf-files"){ hfUi.busy=false; if(ev.ok){ hfUi.repo=ev.repo; hfUi.files=ev.files||[]; hfUi.msg=""; } else hfUi.msg=ev.message||"Could not list files"; hfRepaint(); }
};

/* ---------- voice ---------- */
window.meridianMesh = window.meridianMesh || {};
window.meridianMesh.onSpeech = function (text, fin) {
  if (!listening || voiceCore) return;
  voiceHeard = true;
  const t = String(text || "");
  draft = (voiceBase ? voiceBase + " " : "") + t;
  if (fin) voiceBase = draft;
  const ta = document.getElementById("draft"); if (ta) ta.value = draft;
};
setTimeout(brainSync, 300);

document.addEventListener("click", function (ev) {
  const b = ev.target && ev.target.closest && ev.target.closest("[data-xruncmd]"); if (!b) return;
  ev.preventDefault(); ev.stopPropagation(); runProposed(b.getAttribute("data-xruncmd"));
}, true);

/* a message and its answer on the work steps (front/steps), quietly: the chat shows the answer, the sheet and its diagram
   show how it came to be (what the engines were asked, which model wrote it, how long, what failed). The engines a message
   sets to work (Media, Code on request, the Coder, the Fixer) say their steps as a part of it. */
(function () {
  const send = sendMessage, turn = agentTurn; let run = null;
  sendMessage = async function () {
    const S = MeridianPage.need("steps.sheet"), text = String(draft || "").replace(/\s+/g, " ").trim(), mine = !busy && S && text ? S.begin("Chat", text.slice(0, 160), { quiet: true }) : null;
    if (mine) { ["Media", "Code on request", "Coder", "Fixer"].forEach(mine.holds); mine.onStop(function () { const b = document.getElementById("stop"); if (b && b.onclick) b.onclick(); else { userStop = true; if (live && live.id) cancelTurn(live.id); } }); run = mine; }
    let bad = "";
    try { return await send.apply(this, arguments); }
    catch (e) { bad = String(e && e.message || e); throw e; }
    finally {
      if (mine) {
        const me = S.runs().filter(function (r) { return r.id === mine.id; })[0], last = window.__lastRes || {}, parts = S.runs().some(function (r) { return r.parent === mine.id; });
        mine.end(!bad && !mine.failed, bad || mine.failed || "Answered");
        if (me && !me.steps.length && !parts && !bad) S.forget(mine.id);   /* nothing was done (a command of the page, an empty message) */
        if (run === mine) run = null;
      }
    }
  };
  agentTurn = async function (history, seat) {
    const r = run, S = MeridianPage.need("steps.sheet"), t0 = Date.now(), had = r && S ? S.runs().filter(function (x) { return x.id === r.id; })[0].steps.length : 0;
    const say = function (ok, words) {
      if (!r || !S) return;
      const me = S.runs().filter(function (x) { return x.id === r.id; })[0]; if (!me) return;
      if (me.steps.slice(had).some(function (s) { return s.kind === "model"; })) return;   /* the call to Core said it already */
      r.note("Answer from " + ((seat && (seat.name || seat.model)) || "the model"), words + ", " + Math.round((Date.now() - t0) / 100) / 10 + " s", ok, "model", { engine: "models" });
    };
    try { const out = await turn(history, seat), res = window.__lastRes || {}; if (r) r.failed = ""; say(true, (res.tokens ? res.tokens + " tokens" : "Written") + (res.tps ? ", " + Math.round(res.tps * 10) / 10 + " tokens a second" : "")); return out; }
    catch (e) { if (r) r.failed = String(e && e.message || e).slice(0, 300); say(false, String(e && e.message || e)); throw e; }
  };
})();

/* ---------- go ---------- */
try { refreshKeyFlag(); paint(); mFamilyPrefsPull(); if (window.MeridianBoot) { MeridianBoot.mark("chat ready"); MeridianBoot.state = "ready"; } try { if (window.MeridianShare) MeridianShare.ready(); } catch (e) { } /* long-press Chat's icon: New chat, Ask Aurora (front/shell meridian-open.js) */ if (window.MeridianShortcut) MeridianShortcut.ready({ newchat: function () { openNewChat(); }, aurora: function () { if (window.MeridianAurora) MeridianAurora.open(); } }); }
catch (e) { if (window.MeridianBoot) { MeridianBoot.state = "failed"; MeridianBoot.errors.push(String(e && e.message || e).slice(0, 200)); } throw e; }

/* links from the shared About and Licenses pages open through this app's own bridge */
document.addEventListener("mfam-open", function (e) { try { MeridianPhone.open(String(e.detail.url)); e.preventDefault(); } catch (er) {} });
/* what Core knows (the suggestions of an empty room) comes once the first screen is there */
if (typeof MeridianPage.painted === "function" && !MeridianPage.painted()) MeridianPage.afterPaint(function () { renderRoom(); });

/* front/shell meridian-rest.js: Chat may not rest while it answers or listens */
if (window.MeridianRest) MeridianRest.hold(function () { return busy ? "an answer is on its way" : listening ? "it is listening" : ""; });
