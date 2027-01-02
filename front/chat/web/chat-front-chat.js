/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("app.applyChrome", function () { return applyChrome; });

function applyChrome(){
  document.documentElement.style.setProperty("--ui", String(prefs.uiScale||1));
  document.documentElement.setAttribute("data-theme", prefs.theme||"oled");
  document.documentElement.setAttribute("data-family","chat");
  let motion = prefs.motion||"system";
  if(motion==="system" && window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) motion="reduce";
  if(motion==="off") motion="reduce";
  if(motion==="full") motion="on";
  document.documentElement.setAttribute("data-motion", motion==="on"?"full":motion);
}

/* M2 the empty chat's starters: a few real things to try, each shown only when it works on this phone now (a model
   answers, the picker, Parallel installed, Termux:API, Aurora switched on). A tap fills the message box or opens the
   place; nothing is sent by itself. */
/* M4 "works without internet": the phone has no internet (or Meridian is kept offline) and the model on this phone is up,
   so Chat still answers */

/* Port readiness for the composer and send path. Reuses MeridianPortWin.state / modelOf already observed by the page.
   No second poller. Returns a user-facing reason string when a local turn cannot start, or null when it can (or online). A
   server that is off is no reason: the turn picks a model of the list and Core starts it (engine/answer, models.ready). */
function portBlockReason() {
  if (typeof X === "undefined" || X.choice !== "local") return null;
  const PW = window.MeridianPage && MeridianPage.need ? MeridianPage.need("chat.portwin") : (window.MeridianPortWin || null);
  if (!PW || typeof PW.state !== "function") return null;
  const st = PW.state(MAIN_PORT) || {};
  const m = typeof PW.modelOf === "function" ? PW.modelOf(MAIN_PORT) : null;
  if (st.k === "busy") return "The model is still loading. Wait for it to finish, then send.";
  if (st.k === "up" && m) return null;
  if (typeof meshModels === "function" && meshModels().some(function (x) { return x && !x.missing; })) return null;
  return "There is no model in the list yet. Models › Find models looks for the ones on this phone.";
}
MeridianPage.provide("chat.portblock", function () { return portBlockReason; });

function offlineReady() {
  let net = true;
  try { net = typeof navigator === "undefined" || navigator.onLine !== false; } catch (e) { net = true; }
  try { if (window.MeridianNetState && MeridianNetState().online === false) net = false; } catch (e) { }
  if (net) return false;
  const PW = MeridianPage.need("chat.portwin");
  return !!(PW && PW.modelOf(MAIN_PORT) && PW.state(MAIN_PORT).k === "up");
}
/* M3 the small line under a model's answer: llama.cpp's own writing speed and where it was made ("18 t/s · offline");
   an answer without its own timing shows only where it was made. When the measured record says which model does this kind
   of job, its sentence stands there too ("Qwen3.5-4B: 14 of 18 chat jobs passed") */
/* what a model's tools did for an answer, as a chain: where each step looked (this phone, or the web), what came of it.
   While it works the chain grows and the step that runs is lit; a tap opens the whole turn as its live diagram */
function trail(steps) {
  return steps.map(function (t) {
    return '<div class="x-tn ' + (t.ok == null ? "run" : t.ok ? "ok" : "bad") + '"><i></i><b>' + esc(t.title) + '</b>' + (t.from ? '<em class="' + t.from + '">' + (t.from === "web" ? "web" : "phone") + '</em>' : "") + (t.said ? '<span>' + esc(t.said) + '</span>' : "") + '</div>';
  }).join("");
}
function liveTrail() {
  const S = MeridianPage.need("steps.sheet"), r = S && S.runs().filter(function (x) { return x.engine === "Chat" && !x.end; })[0]; if (!r) return "";
  const t = r.steps.filter(function (s) { return s.lane === "Tools"; }).map(function (s) { const m = /^(web|phone): ([\s\S]*)$/.exec(s.detail || ""); return { title: s.title, ok: s.end ? s.ok !== false : null, from: m ? m[1] : "", said: m ? m[2] : "" }; });
  return t.length ? trail(t) : "";
}
function madeWith(m) {
  if (!m || !(m.tools || []).length) return "";
  const web = m.tools.some(function (t) { return t.from === "web"; });
  return '<details class="x-made-with"><summary>' + m.tools.length + (m.tools.length === 1 ? " step" : " steps") + (web ? " · with the web" : " · on this phone") + '</summary><div class="x-trail">' + trail(m.tools.map(function (t) { const n = String(t.name || "tool").replace(/_/g, " "); return { title: n.charAt(0).toUpperCase() + n.slice(1), ok: t.ok !== false, from: t.from, said: t.said }; })) + '</div></details>';
}
/* what the reader can use stays in the open: the web pages an answer stands on, and asking a model too */
function sourcesOf(m, i) {
  const h = (window.ChatMind && ChatMind.ask ? ChatMind.ask(m, i) : "") + (m.web || []).map(function (w, k) { return '<button type="button" class="x-chip f" data-xurl="' + esc(w.u) + '"><i></i>[' + (k + 1) + '] ' + esc(String(w.t || w.u).slice(0, 40)) + '</button>'; }).join("");
  return h ? '<div class="x-meta">' + h + '</div>' : "";
}
/* how Chat came to the answer (the route, the model's line, the cards it read) opens on a tap: it is not part of the answer */
function howLine(m, i) {
  const h = (window.ChatMind ? ChatMind.chips(m, i) : "") + (m.mesh ? '<span class="x-chip p"><i></i>' + esc(m.mesh) + '</span>' : "")
    + (m.recipes || []).map(function (id) { const r = LIB.items.find(function (x) { return x.id === id; }); return '<span class="x-chip p"><i></i>Recipe ' + esc(id + (r ? " " + r.title : "")) + '</span>'; }).join("")
    + (m.skills || []).map(function (id) { const c = (window.SKILL_CARDS || {})[id] || (/^L-/.test(id) ? learnedAll().find(function (x) { return x.id === id; }) : null); return '<span class="x-chip s"><i></i>' + esc(id + (c ? " " + c.title : "")) + '</span>'; }).join("");
  return h ? '<details class="x-how"><summary>How this answer was made</summary><div class="x-meta">' + h + '</div></details>' : "";
}
function speedLine(m) {
  if (!m || (!m.net && !(m.tps > 0))) return "";
  const line = [m.tps > 0 ? (Math.round(m.tps * 10) / 10) + " t/s" : "", m.net === "offline" ? "offline" : m.net === "online" ? "online" : "", m.chosen ? esc(m.chosen) : ""].filter(Boolean).join(" · ");
  return m.cost ? '<details class="x-speed x-cost"><summary>' + line + '</summary>' + costOf(m.cost) + '</details>' : '<div class="x-speed">' + line + '</div>';
}
/* what this answer cost the phone: only what was measured has a tile (engine/answer answerCost) */
function costOf(n) {
  const gb = function (mb) { return mb >= 1000 ? (mb / 1024).toFixed(1) + " GB" : mb + " MB"; }, ghz = function (x) { return (x / 1000).toFixed(1); }, t = [];
  t.push([n.tps, "tokens a second", n.wrote + " written"]);
  if (n.pps > 0) t.push([Math.round(n.pps), "tokens a second read", n.read + " read"]);
  if (n.firstMs > 0) t.push([(n.firstMs / 1000).toFixed(1) + " s", "to the first word", ""]);
  if (n.mbToken != null) t.push([n.mbToken + " MB", "from storage per token", ""]);
  if (n.heldMb > 0) t.push([gb(n.heldMb), "in memory", gb(n.ownMb) + " its own"]);
  if (n.mhz > 0) t.push([ghz(n.mhz) + " GHz", "clock of its cores", n.allowed > 0 ? "allowed " + ghz(n.allowed) + " of " + ghz(n.most) : ""]);
  if (n.battery > 0) t.push([n.battery + " °C", "battery", ""]);
  return '<div class="x-costs">' + t.map(function (x) { return '<div><b>' + esc(String(x[0])) + '</b><span>' + esc(x[1]) + '</span>' + (x[2] ? '<small>' + esc(x[2]) + '</small>' : "") + '</div>'; }).join("") + '</div>';
}
function starterList() {
  const PW = MeridianPage.need("chat.portwin"), m = PW ? PW.modelOf(MAIN_PORT) : null;
  const answers = X.choice === "online" || !!(PW && m && PW.state(MAIN_PORT).k === "up");
  const P = window.MeridianPhone || {};
  const has = function (pkg) { try { return typeof P.appInstalled === "function" && !!P.appInstalled(pkg); } catch (e) { return false; } };
  const out = [];
  if (answers && typeof P.pickAttach === "function") out.push({ id: "photo", t: "Explain this photo", s: "Pick a picture; I describe it" });
  if (has("com.meridian.parallel") && typeof P.openScreen === "function") out.push({ id: "code", t: "Fix my code", s: "Parallel's Fixer" });
  if (answers && has("com.termux.api")) out.push({ id: "battery", t: "How is my battery?", s: "Its level and temperature" });
  if (window.MeridianAurora && typeof MeridianAurora.tour === "function" && (typeof MeridianAurora.enabled !== "function" || MeridianAurora.enabled())) out.push({ id: "tour", t: "Show me around", s: "Aurora's tour of the apps" });
  return out.slice(0, 4);
}
/* 2026-12-13 the start screen's drawers, one under another on the left from the top: Start (what to try), Status (model,
   llama.cpp, Core, project) and This morning (the Morning Radar NullCloud collects each morning, ranked by meridian-pulse.js).
   One is open at a time; Chat remembers which (x-shelf in localStorage). */
const DRAWERS = [["start", "Start", "Things to try"], ["status", "Status", "Model, llama.cpp, Core, project"], ["morning", "This morning", "News NullCloud found today"]];
let openDrawer = (function () { try { return localStorage.getItem("x-shelf") || "start"; } catch (e) { return "start"; } })();
function morningItems() { try { return window.MeridianPulse ? MeridianPulse.radar(3) : []; } catch (e) { return []; } }
function morningHtml() {
  const L = morningItems();
  if (L.length) return '<div class="x-news">' + L.map(function (x, i) {
    return '<button type="button" class="x-go x-newsrow" data-xnews="' + i + '"><b>' + esc(x.title) + '</b><span>' + esc([x.src || hostOf(x.url), x.isNew ? "new" : ""].filter(Boolean).join(" · ")) + '</span></button>'; }).join("") + '</div>';
  let last = null; try { last = window.MeridianPulse ? MeridianPulse.radarState() : null; } catch (e) { last = null; }
  const when = last && last.at ? new Date(last.at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";
  return '<div class="x-news"><p class="x-newsnone">' + (when ? "Nothing new since " + esc(when) + "." : "NullCloud has not collected the news yet.") + '</p>'
    + '<button type="button" class="x-go on" data-xnews="fetch"><b>Collect now</b><span>Opens NullCloud, which collects today\'s news</span></button></div>';
}
function hostOf(u) { const m = /^[a-z][a-z0-9+.-]*:\/\/([^\/?#:]+)/i.exec(String(u || "")); return m ? m[1].replace(/^www\./, "") : ""; }
function drawers() {
  /* only the open drawer is filled: this runs at every drawing of the page (each menu that opens, each tap in it) */
  const body = { start: function () { return starters() || '<p class="x-newsnone">Nothing to start yet: load a model first.</p>'; }, status: shortcuts, morning: morningHtml };
  return '<div class="x-shelves">' + DRAWERS.map(function (d) {
    const on = openDrawer === d[0];
    return '<section class="x-shelf' + (on ? " open" : "") + '"><button type="button" class="x-shead" data-xshelf="' + d[0] + '" aria-expanded="' + on + '" aria-controls="xd-' + d[0] + '">'
      + '<b>' + esc(d[1]) + '</b><span>' + esc(d[2]) + '</span><i aria-hidden="true">' + (on ? "−" : "+") + '</i></button>'
      + (on ? '<div class="x-sbody" id="xd-' + d[0] + '">' + body[d[0]]() + '</div>' : "") + '</section>';
  }).join("") + '</div>';
}
function newsAsk(x) {
  draft = "Explain this news for me, and what it means for Meridian on my phone: " + x.title + " (" + x.url + ")";
  const ta = document.getElementById("draft"); if (ta) ta.value = draft;
  try { if (window.MeridianPulse) MeridianPulse.radarSeen(); } catch (e) { }
  paint();
}
function starters() {
  const L = starterList(); if (!L.length) return "";
  return '<div class="x-starts">' + L.map(function (x) { return '<button type="button" class="x-go on x-start" data-xstart="' + x.id + '"><b>' + esc(x.t) + '</b><span>' + esc(x.s) + '</span></button>'; }).join("") + '</div>';
}
function startWith(id) {
  const fill = function (t) { draft = t; const ta = document.getElementById("draft"); if (ta) { ta.value = t; try { ta.focus(); } catch (e) { } } paint(); };
  if (id === "photo") { fill("Explain this photo."); pick("image"); }
  else if (id === "code") { try { MeridianPhone.openScreen("com.meridian.parallel", "fixer"); } catch (e) { toast("Parallel did not open."); } }
  else if (id === "battery") fill("How is my battery? Tell me its level and temperature.");
  else if (id === "tour") { try { MeridianAurora.tour(); } catch (e) { } }
}
/* a chat as Markdown: its title, then each of your messages and each answer (who answered, when), with the names of the
   files it carried. Nothing else of the chat (no hidden context, no settings) goes out. */
function chatMarkdown(c, when) {
  const pad = function (n) { return (n < 10 ? "0" : "") + n; };
  const day = function (ts) { const d = new Date(ts); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const out = ["# " + String((c && c.title) || "Chat").replace(/\n/g, " "), "", "_Exported from Meridian Chat, " + day(when || Date.now()) + "._"];
  ((c && c.messages) || []).forEach(function (m) {
    if (m.role !== "user" && m.role !== "assistant") return;
    const who = m.role === "user" ? "You" : "Meridian" + (m.seat ? " (" + m.seat + ")" : "");
    const body = String(m.role === "user" ? (m.shown || m.content || "") : (m.content || "")).trim();
    out.push("", "**" + who + "**" + (m.ts ? " · " + day(m.ts) : ""), "");
    if (body) out.push(body);
    if (m.att && m.att.length) out.push("", m.att.map(function (a) { return "_Attached: " + String(a.name || "file") + "_"; }).join("  \n"));
  });
  return out.join("\n") + "\n";
}
function exportChat(id) {
  const c = chats.find(function (x) { return x.id === id; }); if (!c) return;
  rowMenu = null; paint();
  if (!window.MeridianShareOut || typeof MeridianShareOut.file !== "function") { toast("Export works in the app, through Android's share sheet."); return; }
  const md = chatMarkdown(c), name = String(c.title || "chat").slice(0, 60).trim() + ".md";   /* ShareOut makes it a plain file name */
  let b64 = ""; try { b64 = btoa(unescape(encodeURIComponent(md))); } catch (e) { toast("Could not export this chat."); return; }
  const said = String(MeridianShareOut.file(name, "text/markdown", b64));
  if (said !== "ok") toast(said);
}
function openNewChat(){
  if(busy){ toast("This reply is still running."); return; }
  const cur = chats.find(function(x){ return x.id===view.id; });
  if(cur && (!cur.messages || !cur.messages.length)){
    view={name:"room",id:cur.id}; draft=""; paint();
  } else {
    const c={ id:uid(), title:"New chat", updated:Date.now(), messages:[], seat:cfg.activeSeat, project:X.activeProject||"" };
    chats.unshift(c); saveChats(chats); view={name:"room",id:c.id}; draft="";
    paint();
  }
  const ta=document.getElementById("draft");
  if(ta){ try{ ta.focus(); }catch(e){} }
}
function portChip() {
  /* only ports whose model can talk, each with its model's name; the one picked here answers (front/workspace-selector) */
  const P = askPorts(), w = workPort(); if (!P.length) return "";
  const cur = P.find(function (x) { return x.port === w; }) || P[0], name = function (x) { return x.m ? x.m.name : "no model yet"; };
  const full = cur.port + " · " + name(cur);
  return '<span class="x-port" title="' + esc(full) + '">' + cur.port
    + '<select class="x-port-pick" id="xport" aria-label="' + esc("Who answers: " + full) + '">' + P.map(function (x) {
    return '<option value="' + x.port + '"' + (x.port === cur.port ? " selected" : "") + (x.m ? "" : " disabled") + '>' + esc(name(x)) + ' · ' + x.port + '</option>'; }).join("") + '</select></span>';
}
function roomTitle(){
  const c = chats.find(function(x){ return x.id===view.id; });
  return c ? c.title : "New chat";
}
function seatBar(){
  return '<div class="seats">'+(cfg.seats||[]).map(function(s){
    return '<button type="button" data-seat="'+esc(s.id)+'" class="'+(s.id===cfg.activeSeat?"on":"")+'">'+esc(s.name)+(s.stay?" · in":"")+'</button>';
  }).join("")+'</div>';
}
function aboutBody(){ return aboutOwnBody() + MfxFamily.about('x-card'); }   /* Chat's own part, then the family part */
function aboutOwnBody(){
  return '<div class="x-aboutlogo"><img src="img/meridian-logo.webp" alt="Meridian" draggable="false"><b>Meridian Chat</b></div>'
    + '<p class="x-muted">Meridian Chat answers with the models on this phone (Local models) or with an online provider you add your own key for (Online, BYOK). Projects, instructions, memory and files go with your messages; skills and the shared library add what the family has learned.</p>'
    + '<div class="x-card"><div class="x-cardh"><b>ICM answers</b></div><p class="x-muted">When ICM is on, the model answers under Inputs, Process and Outputs and labels anything it does not know. That is Jake Van Clief\'s Interpretable Context Methodology. It keeps the answer in a shape a smaller model can follow; it does not shrink the model.</p></div>'
    + '<p class="x-sec2">Questions</p>'
    + '<div class="x-card"><b>Where is my key stored?</b><p class="x-muted">In Android Keystore, one per provider. It is never written into a chat or a log.</p></div>'
    + '<div class="x-card"><b>Who else uses it?</b><p class="x-muted">Chat is the one place for API platforms. Parallel and NullCloud ask through Chat with your online seat; they get the answer, never the key.</p></div>'
    + '<div class="x-card"><b>Does the VPN switch start a VPN?</b><p class="x-muted">No. It blocks online answers while Android reports no VPN. A config you paste is written to the Termux home as meridian-vpn.conf; your VPN app has to connect.</p></div>'
    + '<div class="x-card"><b>Where are my files?</b><p class="x-muted">Menu, Storage: the Termux home and the phone storage through Termux, with places (Download, Models, Camera…), Big files, Recent, find, and Read, Attach, Rename, Move, Duplicate and Delete (to Trash, which can restore). It does not install packages.</p></div>'
    + '<p class="x-sec2">Legal</p>'
    + '<div class="x-card"><p class="x-muted">Meridian Chat. Free software under the GNU General Public License version 3 or later (GPL-3.0-or-later): you may use, change and share it; a version passed on stays under the same licence, with its source.</p><p class="x-muted">llama.cpp is MIT, copyright 2023–2026 The ggml authors, commit 33d6135. kryzz-ai is MIT, copyright 2026 Kristofers Kemers, agent loop adapted from commit 867773f. Their licence files ship beside those projects in the source tree.</p><p class="x-muted">The software is provided as is, without warranty.</p></div>'
    + '<div class="x-btns"><button type="button" class="x-btn ghost" id="supportmail">Support: kalyx.solutions@proton.me</button></div>';
}

/* 2.4.5: a redraw keeps your place: the scroll of every scrolled box and of the page, open sections, and the control
   you used (with its cursor). The messages follow the newest one only when you were at the bottom or opened a chat. */
function uiKey(el){
  if(el.id) return "#"+CSS.escape(el.id);
  for(const a of el.attributes){ if(/^data-/.test(a.name) && !/^data-(xhelp)$/.test(a.name)) return el.tagName.toLowerCase()+"["+a.name+'="'+CSS.escape(a.value)+'"]'; }
  if(el.name) return el.tagName.toLowerCase()+'[name="'+CSS.escape(el.name)+'"]';
  return "";
}
function boxKey(el, root){
  if(el.id) return "#"+CSS.escape(el.id);
  const sel = el.tagName.toLowerCase()+Array.from(el.classList).filter(c=>!/^(on|open|hot|busy)$/.test(c)).map(c=>"."+CSS.escape(c)).join("");
  return sel+"|"+Array.prototype.indexOf.call(root.querySelectorAll(sel), el);
}
function boxFind(key, root){
  const k = key.split("|"); if(k.length===1) return root.querySelector(key);
  return root.querySelectorAll(k[0])[Number(k[1])] || null;
}
function uiSnap(root){
  const s = { boxes:[], open:[], focus:null, win:[scrollX, scrollY], msgs:null,
    /* 2.5.8: what was already on screen, so a repaint does not play its entry animation again (the flicker and the
       sheet sliding in again after every Apply, Load or Add) */
    seen:{ sheet: root.querySelector(".x-sheet") ? paintedSheet : undefined, drawer: !!root.querySelector(".x-drawer"), dim: !!root.querySelector(".x-dim,.x-dim2"), nmsg: root.querySelectorAll(".x-me,.x-ai").length } };
  root.querySelectorAll("*").forEach(function(el){ if(el.scrollTop>0 && el.id!=="msgs") s.boxes.push([boxKey(el, root), el.scrollTop]); });
  const ds = root.querySelectorAll("details");
  ds.forEach(function(d, i){ if(d.open){ const sm=d.querySelector("summary"); s.open.push([(sm?sm.textContent:"")+"|"+Array.prototype.filter.call(ds, x=>(x.querySelector("summary")||{}).textContent===(sm||{}).textContent).indexOf(d)]); } });
  const f = document.activeElement;
  if(f && f!==document.body && root.contains(f)){ const k=uiKey(f); if(k) s.focus={ k:k, a:f.selectionStart, b:f.selectionEnd }; }
  const m = document.getElementById("msgs");
  if(m) s.msgs = { top:m.scrollTop, follow: followAnswer, bottom: m.scrollHeight - m.scrollTop - m.clientHeight < 60 };
  return s;
}
function uiRestore(root, s){
  const still = function(el){ el.classList.add("x-still"); };
  if(s.seen.sheet !== undefined && s.seen.sheet === xsheet) root.querySelectorAll(".x-sheet").forEach(still);
  if(s.seen.drawer) root.querySelectorAll(".x-drawer").forEach(still);
  if(s.seen.dim) root.querySelectorAll(".x-dim,.x-dim2").forEach(still);
  Array.prototype.slice.call(root.querySelectorAll(".x-me,.x-ai"), 0, s.seen.nmsg).forEach(still);
  paintedSheet = xsheet;
  const ds = root.querySelectorAll("details");
  s.open.forEach(function(o){ const k=o[0].split("|"), n=Number(k.pop()), txt=k.join("|"); const same=Array.prototype.filter.call(ds, d=>(d.querySelector("summary")||{textContent:""}).textContent===txt); if(same[n]){ still(same[n]); same[n].open=true; } });
  s.boxes.forEach(function(b){ const el=boxFind(b[0], root); if(el) el.scrollTop=b[1]; });
  const m = document.getElementById("msgs");
  const chatNow = (typeof view==="object" && view) ? view.id : null;
  if(m){ if(!s.msgs || s.msgs.bottom || s.msgs.follow || chatNow!==paintedChat) m.scrollTop = m.scrollHeight; else m.scrollTop = s.msgs.top; }
  paintedChat = chatNow;
  if(s.win[0] || s.win[1]) scrollTo(s.win[0], s.win[1]);
  if(s.focus){ let el=null; try{ el=root.querySelector(s.focus.k); }catch(e){} if(el && el.focus){ try{ el.focus({preventScroll:true}); if(s.focus.a!=null && el.setSelectionRange && /^(text|search|url|tel|password|)$/.test(el.type||"")) el.setSelectionRange(s.focus.a, s.focus.b); }catch(e){} } }
}
/* the whole page, drawn from state: the kit's paint() calls it */
function paintPage(){
  applyChrome();
  const root = document.getElementById("app");
  const keep = uiSnap(root);
  root.innerHTML = renderShell();
  if(window.MeridianCoreCard) MeridianCoreCard.wire(root, prefs.lang, null);
  bind();
  uiRestore(root, keep);
}
paintWith(paintPage);
function fmtSize(n) { n = Number(n) || 0; return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " B"; }

/* ---------- context ribbon ---------- */
function ribbon() {
  const chips = [];
  const p = proj();
  if (p) chips.push('<button type="button" class="x-chip p" data-xopen="projects"><i></i>' + esc(p.name) + '</button>');
  /* context-budget banner: rough estimate from the last answer's token count or char length */
  try {
    const c = curChat(); const msgs = c && c.messages || [];
    let chars = 0; msgs.forEach(function (m) { chars += String(m.content || m.shown || "").length; });
    const est = Math.round(chars / 4);
    if (est > 6000) chips.push('<span class="x-chip bad" title="Older turns may be dropped">Context ~' + est + ' tokens — consider a new chat</span>');
  } catch (e) {}
  /* above the chat: the active project and the web when it is on for the next message (memory, instructions and skills live in the menu) */
  if (webBusy) chips.push('<span class="x-chip f"><i class="spin"></i>Searching the web…</span>');
  else if (webOnce || X.web === "on") chips.push('<button type="button" class="x-chip w on" data-xopen="web"><i></i>Web · ' + (webOnce ? "next message" : "on") + '</button>');
  return chips.length ? '<div class="x-ribbon">' + chips.join("") + '</div>' : "";
}

/* ---------- room ---------- */
function mediaBlock(m) {
  const g = m && m.media;
  if (!g || (!g.png && !g.report)) return "";
  const img = g.png ? '<img class="x-made" alt="" src="data:image/png;base64,' + g.png + '">' : "";
  const rep = g.report ? '<p class="x-mediarep">' + esc(g.report).replace(/\n/g, "<br>") + '</p>' : "";
  return '<div class="x-media">' + img + rep + '</div>';
}
function renderRoom() {
  const c = curChat();
  const msgs = c ? c.messages : [];
  let h = ribbon();
  if ((cfg.seats || []).length > 1 && X.choice === "online") h += seatBar();
  h += '<div class="x-msgs" id="msgs">';
  if (!msgs.length && !(busy && live)) {
    h += '<div class="x-empty">' + drawers() + '</div>';
  }
  /* Chat is offline: this lays the answer into GleGoo, after saying that it goes online (core/google) */
  const googleBtn = function (m, i) { const G = MeridianPage.need("google.give"); return G ? G.button({ id: "chat." + i, cls: "x-act", what: "this answer", ideas: ["docs", "mail", "ask", "sheets", "drive"], text: function () { return m.showEn && m.en ? m.en : m.content; } }) : ""; };
  const copyBtn = function (i, cls) { return '<div class="x-acts' + cls + '"><button type="button" class="x-act" data-xcopymsg="' + i + '" aria-label="Copy message">' + svg("copy") + '<span>Copy</span></button></div>'; };
  msgs.forEach(function (m, i) {
    if (m.role === "user") {
      const att = (m.att || []).map(function (a) { return a.thumb ? '<img class="x-thumb" src="' + a.thumb + '" alt="">' : '<span class="x-file">' + svg(a.kind === "zip" ? "zip" : "file") + '<span><b>' + esc(a.name) + '</b><small>' + (a.count ? a.count + " files · " : "") + fmtSize(a.size) + '</small></span></span>'; }).join("");
      h += '<div class="x-me' + (m.tool ? " tool" : "") + '">' + (att ? '<div class="x-att">' + att + '</div>' : "") + esc(m.shown != null ? m.shown : m.content).replace(/\n/g, "<br>") + '</div>' + copyBtn(i, " me");
    } else {
      h += '<div class="x-ai"><div class="x-who"><span class="x-dot"></span>' + esc(m.seat || seatName(cfg.activeSeat)) + '</div><div class="x-body">' + md(m.showEn && m.en ? m.en : m.content) + '</div>' + mediaBlock(m) + (m.en ? '<div class="x-meta"><button type="button" class="x-chip p" data-xorig="' + i + '"><i></i>' + (m.showEn ? "Show the translation" : "Translated by Core · Show original") + '</button></div>' : '') + doctorBtn(m, i) + openBtns(m) + cmdBtns(m)
        + ((m.aurora || []).length ? '<details class="x-aur"><summary>Aurora checked: ' + esc(m.aurora.map(function (a) { return a.what; }).join(", ")) + '</summary><div>' + m.aurora.map(function (a) { return esc(a.text); }).join("<br>") + '</div></details>' : '')
        + sourcesOf(m, i) + madeWith(m) + speedLine(m) + howLine(m, i) + copyBtn(i, "").replace(/<\/div>$/, googleBtn(m, i) + '</div>') + '</div>';
    }
  });
  if (busy && live) {
    h += '<div class="x-ai"><div class="x-who"><span class="x-dot live"></span>' + esc(live.seat || seatName(cfg.activeSeat)) + '</div>'
      + '<div class="x-status" id="xstatus" role="button" tabindex="0" aria-label="Show how this answer comes to be, live"><span class="x-pulse"></span><span id="xstatustext">' + esc(live.status || "Thinking…") + '</span><em id="xtimer"></em></div>'
      + '<div class="x-steps" id="xsteps">' + stepsHtml() + '</div><div class="x-trail" id="xtrail">' + liveTrail() + '</div><div class="x-body" id="livebubble">' + esc(visibleText(live.text)) + '</div></div>';
  }
  h += '</div>';
  /* A picture sits large, with a round remove. A zip or a document stays a chip. */
  const pics = [], chips = [];
  pendingAtt.forEach(function (a, i) {
    const x = '<button type="button" data-xrm="' + i + '" aria-label="Remove">×</button>';
    if (a.kind === "image" && a.thumb) pics.push('<span class="x-pic"><img src="' + a.thumb + '" alt="">' + x + '</span>');
    else chips.push('<span class="x-attchip">' + (a.thumb ? '<img src="' + a.thumb + '" alt="">' : svg(a.kind === "zip" ? "zip" : a.kind === "image" ? "img" : "file")) + '<b>' + esc(a.name) + (a.count ? " · " + a.count + " files" : "") + '</b>' + x + '</span>');
  });
  if (attBusy) chips.push('<span class="x-attchip busy"><i class="spin"></i><b>Reading file…</b></span>');
  const attRow = (pics.length ? '<div class="x-pics">' + pics.join("") + '</div>' : "") + (chips.length ? '<div class="x-atts">' + chips.join("") + '</div>' : "");
  /* N (2026-12-13): the pill message box. + on the left, the field, then the microphone and Send or Stop on the right.
     The project button sits on the line above; the voice wave shows inside the field while it listens. */
  const block = portBlockReason();
  if (block) h += '<div class="x-portblock" role="status" aria-live="polite">' + esc(block) + '</div>';
  h += '<div class="x-composer x-pillbox">' + attRow
    + (proj() ? '<div class="x-projrow"><button type="button" class="x-pill" id="xtools">' + esc(proj().name) + '</button></div>' : '')
    + '<div class="x-row"><button type="button" class="x-round" id="xplus" aria-label="Add">' + svg("plus") + '</button>'
    + '<div class="x-field"><textarea id="draft" rows="1" aria-label="Message" placeholder="' + (listening ? "Listening…" : "Ask anything…") + '">' + esc(draft) + '</textarea>'
    + '<div class="x-wave' + (listening ? " on" : "") + '" id="xwave" aria-hidden="true">' + Array.from({ length: 24 }, function (_, i) { return '<i style="--d:' + (i * 53 % 700) + 'ms"></i>'; }).join("") + '</div></div>'
    + '<button type="button" class="x-round' + (listening ? " rec" : "") + '" id="xmic" aria-label="Voice">' + svg("mic") + '</button>'
    + (busy ? '<button type="button" class="x-send stop" id="stop" aria-label="Stop">' + svg("stop") + '</button>' : '<button type="button" class="x-send" id="send" aria-label="Send">' + svg("send") + '</button>')
    + '</div></div>';
  return h;
}
function stepsHtml() {
  return turnSteps.map(function (s, i) { return '<span class="' + (i === turnSteps.length - 1 ? "on" : "") + '">' + esc(s) + '</span>'; }).join("");
}
/* The view goes with the answer from the moment a message is sent until the owner scrolls up himself; back at the end it goes
   along again. (S26, 28 December: a message sent from higher up stayed under the edge, and so did its answer.) */
var followAnswer = false;
function follow(on) { followAnswer = !!on; const m = document.getElementById("msgs"); if (m && on) m.scrollTop = m.scrollHeight; }
document.addEventListener("touchmove", function (e) { const m = e.target && e.target.closest && e.target.closest("#msgs"); if (m) setTimeout(function () { followAnswer = busy && m.scrollHeight - m.scrollTop - m.clientHeight < 60; }, 60); }, { passive: true });
function paintLive() {
  if (live && live.status && turnSteps[turnSteps.length - 1] !== live.status) { turnSteps.push(live.status); if (turnSteps.length > 6) turnSteps.shift(); }
  const el = document.getElementById("livebubble");
  if (el && live) el.innerHTML = md(visibleText(live.text)) || '<span class="x-caret"></span>';
  const st = document.getElementById("xstatustext"); if (st && live) st.textContent = live.status || "Thinking…";
  const sp = document.getElementById("xsteps"); if (sp) sp.innerHTML = stepsHtml();
  const tr = document.getElementById("xtrail"), th = tr ? liveTrail() : ""; if (tr && tr.__h !== th) { tr.__h = th; tr.innerHTML = th; }
  const msgs = document.getElementById("msgs"); if (msgs && followAnswer) msgs.scrollTop = msgs.scrollHeight;
}
/* ---------- shell: glass header, no bottom bar, drawer ---------- */
function renderShell() {
  const body = renderRoom(), title = roomTitle();
  const s = activeSeat();
  const p = proj();
  /* 2.5.0 family shell: Meridian logo top-left (the apps drawer), settings and the Core status top-right, as in every app */
  const head = '<header class="x-top"><span class="x-logo" data-mshell-logo role="button" tabindex="0" aria-label="Meridian apps">' + LOGO + '</span>'
    + '<button type="button" class="x-ib" id="xmenu" aria-label="Chats">' + svg("menu") + '</button>'
    + '<div class="x-ttl"><b>' + esc(title) + '</b><span>' + (offlineReady() && !p ? '<i class="x-offline" title="No internet: the model on this phone answers">' + svg("wifioff") + 'Works without internet</i>' : esc(p ? "Project · " + p.name : "Meridian Chat")) + '</span></div>'
    + portChip()
    + (window.MeridianFamilyUi && MeridianFamilyUi.head ? MeridianFamilyUi.head() : '') + '</header>';
  return '<div class="x-bg"><div class="x-orb"></div><div class="x-floor"></div></div>' + head
    + '<div id="main" class="x-main"><div class="x-page">' + body + '</div></div>'
    + drawerHtml() + (xsheet ? xsheetHtml() : "") + navHtml() + toastEl()
    + (undoChat ? '<div class="x-undo" role="status"><span>Chat deleted</span><button type="button" id="xundo">Undo</button></div>' : "");
}
/* N (2026-12-13): the family's one bottom menu (front/theme meridian-nav.css). Every tab opens a page Chat already has. */
const NAV_TABS = [["chat", "chat", "Chat"], ["phone", "sliders", "Models"], ["files", "file", "Files"], ["settings", "gear", "Settings"]];
function navTab() {
  if (!xsheet) return "chat";
  if (/^(phone|mesh|lab|fit|online)$/.test(xsheet)) return "phone";
  if (xsheet === "files" || xsheet === "tfiles") return "files";
  return xsheet === "settings" ? "settings" : "";
}
function navHtml() {
  const on = navTab();
  return '<nav class="mf-nav mf-row" aria-label="Main">' + NAV_TABS.map(function (t) {
    return '<button type="button" data-xnav="' + t[0] + '"' + (on === t[0] ? ' class="on" aria-current="page"' : '') + ' aria-label="' + t[2] + '">' + svg(t[1]) + '<span>' + t[2] + '</span></button>';
  }).join("") + '</nav>';
}
function drawerHtml() {
  if (!drawerOpen) return "";
  const it = function (key, icon, label, tail, on) { return '<button type="button" class="x-it' + (on ? " on" : "") + '" data-xgo="' + key + '">' + svg(icon) + '<span>' + esc(label) + '</span>' + (tail || "") + '</button>'; };
  const dot = function (ok) { return '<i class="x-st' + (ok ? "" : " off") + '"></i>'; };
  const cnt = function (n) { return n ? '<em>' + n + '</em>' : ""; };
  const q = xsearch.toLowerCase();
  const recent = chats.filter(function (c) { return !q || String(c.title || "").toLowerCase().indexOf(q) >= 0 || (c.messages || []).some(function (m) { return String(m.content || "").toLowerCase().indexOf(q) >= 0; }); }).slice(0, q ? 30 : 8);
  const skillsOn = Object.keys(X.skills).filter(function (k) { return X.skills[k]; }).length;
  /* 3.0.32 groups that fold (remembered), Models first with what runs now */
  const fold = X.drawerFold || {};
  const grp = function (key, title, body, note) { const shut = !q && fold[key]; return '<button type="button" class="x-sec x-fold' + (shut ? " shut" : "") + '" data-xfold="' + key + '" aria-expanded="' + !shut + '"><span>' + esc(title) + '</span>' + (note ? '<small>' + note + '</small>' : '') + '<i></i></button>' + (shut ? "" : '<div class="x-grp">' + body + '</div>'); };
  const lm = meshModels().find(function (m) { return m.id === X.mesh.loaded; });
  const runNote = X.choice === "online" ? "online" : lm ? esc(String(lm.name).replace(/[-_.](i?q\d[\w]*|f16|bf16)$/i, "")) + " · " + esc(meshRunsOn(lm).split(" · ").slice(0, 2).join(" · ")) : "";
  return '<div class="x-dim" id="xdim"></div><aside class="x-drawer" id="xdrawer"><div class="x-brand"><span class="x-dot big"></span><b>Meridian Chat</b></div>'
    + '<button type="button" class="x-new" data-xgo="new">' + svg("plus") + 'New chat</button>'
    + '<label class="x-search">' + svg("search") + '<input id="xsearch" placeholder="Search chats" value="' + esc(xsearch) + '"></label>'
    + grp("models", "Models", it("phone", "sliders", "Tweaks", X.choice === "local" ? "on" : cnt(meshModels().length)) + it("lab", "flask", "Model Lab", "") + it("online", "cloud", "Online (BYOK)", X.choice === "online" ? "on" : ""), runNote ? '<i class="x-st"></i>' + runNote : "")
    + grp("work", "Workspace", it("projects", "folder", "Projects", cnt(X.projects.length), !!proj()) + it("instructions", "doc", "Instructions", "") + it("memory", "mem", "Memory", cnt(X.memory.length))
      + it("files", "file", "Files", cnt(X.files.length)) + it("tfiles", "folder", "Storage", "") + it("adapters", "plug", "Adapters", "") + it("prompts", "quote", "Prompt library", cnt(X.prompts.length)))
    + grp("conn", "Connectors", it("gh", "git", "GitHub", dot(!!(X.conn && X.conn.gh && X.conn.gh.token))) + it("hf", "hf", "Hugging Face", dot(!!(X.conn && X.conn.hf && X.conn.hf.token))) + it("web", "search", "Web search", '<em>' + esc(webEngineName()) + '</em>'))
    + grp("plug", "Plugins", it("recipes", "lib", "Recipes", cnt(LIB.items.length)) + it("kpack", "book", "Recipe pack", cnt(packCount())) + it("lessons", "book", "Shared library", cnt((X.kept || []).length)) + it("skills", "star", "Skills", cnt(skillsOn)))
    + '<p class="x-sec">' + (q ? "Results" : "Recent") + '</p>'
    + recent.map(function (c) {   /* long-press a chat: Rename, Delete */
      return '<button type="button" class="x-recent' + (c.id === view.id ? " on" : "") + '" data-open="' + esc(c.id) + '">' + esc(c.title || "New chat") + '</button>'
        + (rowMenu === c.id ? '<div class="x-rowmenu"><button type="button" data-xren="' + esc(c.id) + '">' + svg("pen") + 'Rename</button><button type="button" data-xexp="' + esc(c.id) + '">' + svg("doc") + 'Export</button><button type="button" class="danger" data-xdel="' + esc(c.id) + '">' + svg("trash") + 'Delete</button></div>' : "");
    }).join("")
    + '<p class="x-sec">App</p>'
    + (window.MeridianClusterSwitch ? it("cluster", "chip", "Phone cluster", "") : "")   /* 2.6.58: back (7b582ed dropped it with the CPU clusters, but this is the multi-phone cluster) */
    + '<button type="button" class="x-it" data-guide="start">' + svg("doc") + '<span>Guide</span></button>'
    + '<button type="button" class="x-it" data-sysmap="1">' + svg("chip") + '<span>What it does</span></button>'
    + it("about", "doc", "About", "")   /* Settings: one entry, the gear in the family header (Phase C) */
    + '</aside>';
}

/* ---------- model pill, phone panel, models ---------- */
function pillText(s) {
  if (!X.choice) return "Choose model";
  if (X.mesh && X.mesh.on) { const lm = meshModels().find(function (m) { return m.id === X.mesh.loaded; }); return "Mesh · " + (X.mesh.lock ? meshName(X.mesh.lock) + " (locked)" : lm ? lm.name : "auto"); }
  if (!s) return "Model";
  if (s.provider === "custom" && /^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || "")) return "Local model";
  return shortModel(s.model || provModel(s.provider) || s.provider || "Online");
}
/* the header shows the model's own name: "openai/gpt-oss-120b:free" -> "gpt-oss-120b" */
function shortModel(id) { return String(id).split("/").pop().replace(/:free$/, ""); }
function tcHtml() {
  const on = tcLinked();
  const note = on ? "Connected. Termux answered a test command." : tc.step === "waiting" ? "Paste in Termux and press Enter. Termux brings you back here." : tc.step === "missing" ? "Termux is not installed. Get it from GitHub (Core › Setup installs it for you) or F-Droid, not the Play Store." : "";
  return '<p class="x-muted">' + (window.MeridianFamilyUi && MeridianFamilyUi.coreLinksTermux && MeridianFamilyUi.coreLinksTermux() ? "Meridian Core links Termux for every app: Connect opens Core, where one tap does it." : "One tap copies the setup line and opens Termux. Paste it there and press Enter; it brings you back here connected. You do this once.") + '</p>'
    + '<div class="x-btns"><button type="button" class="x-btn" id="xtrun">' + (on ? "Check the link" : tc.step === "waiting" ? "Copy and open Termux again" : "Connect Termux") + '</button></div>'
    + (note ? '<p class="x-muted" role="status">' + esc(note) + '</p>' : "")
    ;
}

/* ---------- sheets ---------- */
function sheetWrap(title, inner) { return '<div class="x-dim2" id="xsdim"></div><div class="x-sheet" role="dialog" aria-label="' + esc(title) + '"><div class="x-grab"></div><div class="x-sheeth"><b>' + esc(title) + '</b><button type="button" class="x-ib sm" id="xsclose" aria-label="Close">' + svg("x") + '</button></div>' + inner + '</div>'; }
function xsheetHtml() {
  if (xsheet === "mesh") { xsheet = "phone"; if (window.PhonePage) { PhonePage.open("models"); return PhonePage.page(); } }   /* Local models live in Tweaks */
  if (xsheet === "online") return sheetWrap("Online (BYOK)", onlineBody());
  if (xsheet === "fit") return window.PhonePage ? PhonePage.fitPage() : sheetWrap("Fit check", fitBody());
  if (xsheet === "lab" && window.ModelLab) return sheetWrap("Model Lab", ModelLab.body());   /* 3.0.00: speed, tests and the Store */
  if (xsheet === "plus") return sheetWrap("Add to this message",
    '<div class="x-grid"><button type="button" data-xpick="image">' + svg("img") + 'Image</button><button type="button" data-xpick="file">' + svg("zip") + 'File or .zip</button>'
    + '<button type="button" data-xgo="files">' + svg("file") + 'From Files</button><button type="button" data-xgo="prompts">' + svg("lib") + 'Prompt</button><button type="button" id="xwebonce">' + svg("search") + 'Search the web</button><button type="button" data-xgo="web">' + svg("cloud") + 'Web settings</button><button type="button" data-xgo="gh">' + svg("git") + 'From GitHub</button></div>'
    + '<p class="x-muted">Images go to models that can see images. A .zip is opened on the phone; its text files (code, md, json, txt, logs) are added to the message. Max 10 MB per file.</p>');
  if (xsheet === "projects") {
    const list = X.projects.map(function (p) {
      return '<div class="x-card' + (p.id === X.activeProject ? " on" : "") + '"><div class="x-cardh"><b>' + esc(p.name) + '</b><span>' + (p.files || []).length + ' files</span></div>'
        + '<textarea data-xpinst="' + esc(p.id) + '" rows="3" placeholder="Project instructions (sent with every chat in this project)">' + esc(p.instructions || "") + '</textarea>'
        + '<div class="x-chips">' + (p.files || []).map(function (fid) { const f = X.files.find(function (x) { return x.id === fid; }); return f ? '<span class="x-chip f"><i></i>' + esc(f.name) + '<button type="button" data-xpunfile="' + esc(p.id) + '|' + esc(fid) + '">×</button></span>' : ""; }).join("") + '</div>'
        + '<div class="x-btns"><button type="button" class="x-btn" data-xpact="' + esc(p.id) + '">' + (p.id === X.activeProject ? "Active" : "Use") + '</button><button type="button" class="x-btn ghost" data-xpfile="' + esc(p.id) + '">Add file</button><button type="button" class="x-btn ghost danger" data-xpdel="' + esc(p.id) + '">Delete</button></div></div>';
    }).join("");
    return sheetWrap("Projects", '<p class="x-muted">A project gives every chat in it the same instructions and files.</p>' + list
      + '<div class="x-btns"><button type="button" class="x-btn" id="xpnew">New project</button>' + (X.activeProject ? '<button type="button" class="x-btn ghost" id="xpnone">No project</button>' : "") + '</div>');
  }
  if (xsheet === "instructions") return sheetWrap("Instructions",
    '<p class="x-muted">Sent with every message in every chat. Projects can add their own.</p><textarea id="xinst" rows="7" placeholder="For example: answer in Croatian, keep it short, show commands in code blocks.">' + esc(X.instructions || "") + '</textarea>'
    + '<label class="x-muted">Tone</label><select id="xtone"><option value="">Default</option>' + ["Short and direct", "Friendly", "Formal", "Teacher"].map(function (t) { return '<option' + (X.tone === t ? " selected" : "") + '>' + t + '</option>'; }).join("") + '</select>'
    + '<label class="x-toggle"><span><b>Me mode</b><small>Your message is your permission: termux commands that only read (ls, cat, grep, git status, df …) run at once. Everything that changes something waits for one tap. Off when web results or files are in the turn.</small></span><input type="checkbox" id="xme"' + (X.me ? " checked" : "") + '></label>'
    + '<label class="x-toggle"><span><b>Online when local fails</b><small>Off: your messages never leave this phone. On: when no local model can answer, the turn goes to your online seat (said above the answer). Online seats you pick yourself always go online.</small></span><input type="checkbox" id="xonline"' + (X.online ? " checked" : "") + '></label>'
    + (function () {
      const ts = teacherSeats(), n = trainAll().filter(function (r) { return r.teacher; }).length;
      return '<label class="x-toggle"><span><b>Teacher</b><small>' + (ts.length ? "When a Me mode command or file check fails, the online seat tries the same turn; its fix runs the same way, and when it passes, it becomes a training example for that adapter." : "Needs an online seat with a key (Settings › Seats).") + '</small></span><input type="checkbox" id="xteach"' + (X.teacher ? " checked" : "") + (ts.length ? "" : " disabled") + '></label>'
        + (ts.length ? '<label class="x-muted">Teacher seat</label><select id="xteachseat"><option value="">First online seat with a key</option>' + ts.map(function (s) { return '<option value="' + esc(s.id) + '"' + (X.teacherSeat === s.id ? " selected" : "") + '>' + esc(s.name + " · " + (s.model || provModel(s.provider))) + '</option>'; }).join("") + '</select>'
          + '<label class="x-toggle"><span><b>Teacher in the background</b><small>After each local answer, one request to the teacher (it costs): when its own answer is better, that answer is saved for the adapter. Nothing is shown in the chat.</small></span><input type="checkbox" id="xteachbg"' + (X.teacherBg ? " checked" : "") + '></label>' : "")
        + (n ? '<p class="x-muted">' + n + " training example" + (n === 1 ? "" : "s") + " from the teacher so far.</p>" : "");
    })()
    + '<div class="x-btns"><button type="button" class="x-btn ghost" id="xtrainexp">Export training data (' + trainAll().length + ')</button></div>'
    + '<label class="x-toggle"><span><b>ICM headings</b><small>Answer under Inputs, Process, Outputs</small></span><input type="checkbox" id="xicm"' + (X.icm ? " checked" : "") + '></label>'
    + '<div class="x-btns"><button type="button" class="x-btn" id="xinstsave">Save</button></div>');
  if (xsheet === "memory") return sheetWrap("Memory",
    '<p class="x-muted">Facts the assistant keeps in mind in every chat. Only what you add here is remembered.</p>'
    + X.memory.map(function (m, i) { return '<div class="x-memrow"><span>' + esc(m) + '</span><button type="button" data-xmemdel="' + i + '">×</button></div>'; }).join("")
    + '<div class="x-addrow"><input id="xmemnew" placeholder="Add a fact, e.g. My phone is a Galaxy S26"><button type="button" class="x-btn" id="xmemadd">Add</button></div>');
  if (xsheet === "files") return sheetWrap("Files",
    '<p class="x-muted">Everything you attached. Tap Attach to add one to the next message.</p>'
    + (X.files.length ? X.files.slice().reverse().map(function (f) { return '<div class="x-memrow"><span>' + svg(f.kind === "image" ? "img" : f.kind === "zip" ? "zip" : "file") + esc(f.name) + ' <small>' + fmtSize(f.size) + '</small></span><span class="x-mini"><button type="button" data-xfatt="' + esc(f.id) + '">Attach</button><button type="button" data-xfdel="' + esc(f.id) + '">×</button></span></div>'; }).join("") : '<p class="x-muted">No files yet. Use + in the chat.</p>'));
  if (xsheet === "prompts") return sheetWrap("Prompt library",
    X.prompts.map(function (p) { return '<div class="x-memrow"><span><b>' + esc(p.title) + '</b><small>' + esc(p.text.slice(0, 90)) + '</small></span><span class="x-mini"><button type="button" data-xprompt="' + esc(p.id) + '">Use</button><button type="button" data-xprdel="' + esc(p.id) + '">×</button></span></div>'; }).join("")
    + '<input id="xprt" placeholder="Title"><textarea id="xprx" rows="3" placeholder="Prompt text"></textarea><div class="x-btns"><button type="button" class="x-btn" id="xpradd">Save prompt</button>' + ((draft || "").trim() ? '<button type="button" class="x-btn ghost" id="xprfromdraft">Save current message</button>' : "") + '</div>');
  if (xsheet === "skills") {
    const T = window.ONE_TREE;
    if (!T) return sheetWrap("One Knowledge Tree", '<p class="x-muted">The tree file (one-tree.js) is missing.</p>');
    return sheetWrap("One Knowledge Tree",
      '<p class="x-muted">APEX-ENGINEER v6, edition ' + esc(T.edition) + '. Every model, local or online, follows this one tree. A branch that is off stops sending its skill cards with your messages. "Mapped" means the branch exists but has no skill cards yet.</p>'
      + T.branches.map(function (b) {
        const n = b.subs.reduce(function (a, sb) { return a + sb.cards.length; }, 0);
        return '<label class="x-toggle"><span><b>' + b.n + '. ' + esc(b.name) + '</b><small>' + b.subs.length + ' sub-branches · ' + (n ? n + ' skill cards' : 'mapped, no cards yet') + '</small></span><input type="checkbox" data-xskill="' + b.n + '"' + (X.skills[b.n] !== false ? " checked" : "") + '></label>'
          + '<details class="x-mset"><summary>Sub-branches</summary>' + b.subs.map(function (sb) {
            return '<div class="x-memrow"><span><b>' + esc(sb.id + ' ' + sb.name) + '</b><small>' + (sb.cards.length ? sb.cards.map(function (c) { return esc(c + ' ' + ((T.titles || {})[c] || '')); }).join(' · ') : 'Mapped · no cards yet') + (sb.note ? ' · ' + esc(sb.note) : '') + '</small></span></div>';
          }).join("") + '</details>';
      }).join(""));
  }
  if (xsheet === "lessons") return sheetWrap("Shared library", lessonsHtml());
  if (xsheet === "tconnect") return sheetWrap("Connect Termux", tcHtml());
  if (xsheet === "settings") return sheetWrap("Settings", settingsBody());
  if (xsheet === "adapters" && window.MeridianAdapterPage) return sheetWrap("Adapters", MeridianAdapterPage.body()).replace('class="x-sheet"', 'class="x-sheet st-tall"');
  if (xsheet === "tfiles") return window.MeridianStorage ? sheetWrap("Storage", MeridianStorage.body()).replace('class="x-sheet"', 'class="x-sheet st-tall"') : sheetWrap("Termux files", termuxBody());
  if (xsheet === "about") return sheetWrap("About", aboutBody());
  if (xsheet === "phone" && window.PhonePage) return PhonePage.page();
  if (xsheet === "family") return sheetWrap("Meridian Family", window.MeridianFamilyUi.plate(BUILD.pkg));
  if (xsheet === "recipes") {
    const man = LIB.manifest; const total = (man && man.total) || 124;
    const build = "cp /sdcard/Download/recipe-forge.py ~/ 2>/dev/null; python ~/recipe-forge.py";
    return sheetWrap("Recipe library",
      '<div class="x-stat"><div class="x-stath"><b>Recipes</b><span>' + LIB.items.length + " of " + total + '</span></div>' + '<div class="x-bar"><i style="width:' + Math.max(2, Math.round(100 * LIB.items.length / total)) + '%"></i></div>'
      + '<p class="x-muted">' + (LIB.synced ? "Synced " + new Date(LIB.synced).toLocaleString() : "Not synced yet") + (man && man.updated ? " · built " + esc(man.updated.replace("T", " ")) : "") + '</p></div>'
      + (libBusy ? '<p class="x-muted"><i class="x-pulse" style="display:inline-block"></i> ' + esc(libBusy) + '</p>' : '')
      + '<div class="x-btns"><button type="button" class="x-btn" id="xlibsync"' + (libBusy ? " disabled" : "") + '>Sync library</button><button type="button" class="x-btn ghost" id="xlibopen">Open Termux</button></div>'
      + '<div class="x-btns"><button type="button" class="x-btn ghost" data-xgo="kpack">Browse the recipe pack (' + packCount() + ' cards)</button></div>'
      + '<p class="x-sec2">Build recipes (online agent, in Termux)</p><p class="x-muted">Groq turns the 124 skill cards into step-by-step recipes in ~/meridian-library. Stop any time; it resumes. Then tap Sync library.</p>'
      + '<div class="x-code"><div class="x-codeh"><span>termux</span><span class="x-mini"><button type="button" class="x-copy" data-xcopycmd="' + esc(build) + '">Copy</button></span></div><pre>' + esc(build) + '</pre></div>'
      + '<p class="x-muted">Lessons that Local writes (lines starting with LESSON:) are saved to ~/meridian-library/lessons. Fold them into the recipes:</p>'
      + '<div class="x-code"><div class="x-codeh"><span>termux</span><span class="x-mini"><button type="button" class="x-copy" data-xcopycmd="python ~/recipe-forge.py --lessons">Copy</button></span></div><pre>python ~/recipe-forge.py --lessons</pre></div>'
      + (LIB.items.length ? '<p class="x-sec2">In the library</p>' + LIB.items.slice(0, 200).map(function (r) { return '<div class="x-memrow"><span><b>' + esc(r.id + " " + r.title) + '</b><small>' + esc((r.keywords || []).slice(0, 6).join(", ")) + '</small></span></div>'; }).join("") : ''));
  }
  if (xsheet === "web") {
    const L = WEB_COPY; const eng = webEngine();
    const opt = function (list, cur) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (cur === o[0] ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join(""); };
    const part = function (k, html) { return '<div data-xeng="' + k + '"' + (eng === k ? "" : " hidden") + '>' + html + '</div>'; };
    const keyIn = function (id, saved, ph) { return '<input id="' + id + '" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(saved ? L.savedPaste : ph) + '">'; };
    return sheetWrap(L.title,
      '<p class="x-muted">' + esc(L.intro) + '</p>'
      + '<p class="x-muted">' + esc(L.learned + ": " + learnedAll().length) + '</p>'
      + '<label class="x-muted">' + esc(L.when) + '</label><select id="xwebmode">' + opt([["auto", L.auto], ["on", L.always], ["off", L.off]], X.web) + '</select>'
      + '<label class="x-muted">' + esc(L.engine) + '</label><select id="xengine">' + opt([["ddg", "DuckDuckGo"], ["brave", "Brave"], ["searx", "SearXNG"], ["custom", L.custom]], eng) + '</select>'
      + part("searx", '<label class="x-muted">' + esc(L.searx) + '</label><input id="xsearx" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://searx.example.org" value="' + esc(X.searxUrl || "") + '"><p class="x-muted">' + esc(L.searxHint) + '</p>')
      + part("custom", '<label class="x-muted">' + esc(L.customUrl) + '</label><input id="xcustom" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://example.org/search?q={q}" value="' + esc(X.customUrl || "") + '">')
      + '<label class="x-muted">Brave Search API key ' + esc(X.braveKey ? L.saved : L.optional) + '</label>' + keyIn("xbrave", X.braveKey, "BSA...")
      + '<p class="x-muted">' + esc(L.fallback) + '</p>'
      + '<div class="x-btns"><button type="button" class="x-btn" id="xwebsave">' + esc(L.save) + '</button><button type="button" class="x-btn ghost" id="xbraveimport">' + esc(L.importEnv) + '</button>' + (X.braveKey ? '<button type="button" class="x-btn ghost danger" id="xbraveclear">' + esc(L.removeBrave) + '</button>' : '') + '</div>');
  }
  if (xsheet === "gh" && window.MeridianConnectors) return sheetWrap("GitHub", MeridianConnectors.ghBody());
  if (xsheet === "hf" && window.MeridianConnectors) return sheetWrap("Hugging Face", MeridianConnectors.hfBody());
  return "";
}

function askInbox() {
  if (busy || !window.MeridianBus) return;
  let q = null;
  try { MeridianBus.inbox("cmd.chat").forEach(function (e) { if (!q && e.data && e.data.kind === "ask" && e.data.text) { q = e.data; MeridianBus.take("cmd.chat", e.key); } }); } catch (e) { }
  if (!q) return;
  draft = String(q.text).slice(0, 4000); paint(); doSend();
}   /* Send was pressed with no model: the message goes out once a model is picked */
/* Settings (the gear top right): the family part (look, feel), the same in all five apps */
/* 2.6.58: Models and Data are back under the family part (45ce482 had dropped them, and with them Import from Meridian
   Family and Delete all chats, which lived nowhere else). The models themselves are still chosen on the Phone page. */
function settingsBody() {
  return '<div class="x-card">' + MfxFamily.html() + '</div>'
    + '<p class="x-sec2">Models</p>'
    + '<div class="x-card"><div class="x-cardh"><b>Local models</b><span>' + meshModels().length + ' in the list</span></div><p class="x-muted">Load models from this phone, more than one at a time, each with its own settings. The model that answers is picked on the Phone page.</p>'
    + '<div class="x-btns"><button type="button" class="x-btn" data-xgo="mesh">Local models</button><button type="button" class="x-btn ghost" data-xgo="online">Online (BYOK)</button><button type="button" class="x-btn ghost" data-xgo="fit">Fit check</button></div></div>'
    + '<p class="x-sec2">Data</p><div class="x-btns">' + (window.MeridianImport ? '<button type="button" class="x-btn ghost" id="ximport">Import from Meridian Family</button>' : '') + '<button type="button" class="x-btn ghost" id="xwipe">Delete all chats</button></div>';
}
function setChoice(c) {
  if (c === "online" && ONLINE_OFF) { toast(ONLINE_OFF); return; }
  X.choice = c; X.mesh.on = c === "local";
  if (c === "online") { cfg.mode = "online"; if (cfg.provider === "custom") cfg.provider = "groq"; const w = (cfg.seats || []).find(function (x) { return x.mode === "online" && x.provider !== "custom"; }); if (w) cfg.activeSeat = w.id; try { saveCfg(cfg); } catch (e) {} }
  saveX();
}
/* ---- "?" help windows ---- */
/* 2.5.0: one group per kernel policy, exactly as related_cpus says (MClock, the reader every screen uses); never merged by
   clock and never named by guess. */
function coreGroups() {
  return (readPhone().clusters || []).filter(function (c) { return c.ids && c.ids.length; }).map(function (c) {
    const a = c.ids[0], b = c.ids[c.ids.length - 1];
    return { from: a, to: b, n: c.ids.length, max: c.hw, range: a === b ? String(a) : a + "-" + b, };
  });
}
function coreLayoutHtml() {
  const g = coreGroups();
  if (!g.length) return '<p class="x-muted">' + esc("Could not read this phone's cores here. In Termux run:") + ' <code>cat /sys/devices/system/cpu/cpu*/cpufreq/cpuinfo_max_freq</code> ' + esc("(one line per core, cpu0 first).") + '</p>';
  const fast = g.slice().sort(function (a, b) { return b.max - a.max; }), top = fast.filter(function (x) { return x.n > 1; })[0] || fast[0], two = fast.slice(0, 2).sort(function (a, b) { return a.from - b.from; });
  const pair = two.length === 2 && two[0].to + 1 === two[1].from ? { range: two[0].from + "-" + two[1].to, n: two[0].n + two[1].n } : null;
  const cores = function (n) { return n + (n === 1 ? " core" : " cores"); };
  return '<p class="x-hsub">' + esc("This phone") + '</p><div class="x-hcores">' + g.map(function (x) { return '<div><b>' + x.range + '</b><span>' + esc(cores(x.n) + " · up to ") + (x.max / 1000).toFixed(2) + ' GHz</span></div>'; }).join("") + '</div>'
    + '<p class="x-muted">' + esc("Examples for this phone:") + ' <code>' + top.range + '</code> ' + esc("with threads") + ' <code>' + top.n + '</code>' + (pair ? ', ' + esc("or") + ' <code>' + pair.range + '</code> ' + esc("with threads") + ' <code>' + pair.n + '</code>' : '') + '.</p>';
}
function showHelp(key, i) {
  const h = HELP[key]; if (!h) return;
  const d = h.en;
  const m = X.mesh.models[Number(i)], tu = m ? meshTuneFor(m) : null;
  let body = d[1];
  if (h.cores) body += coreLayoutHtml();
  if (h.layers && m) body += '<p class="x-muted">' + esc((m.meta && m.meta.layers ? m.name + (" has " + m.meta.layers + " layers.") : "Layer count unknown: run Memory check on this model to read it.") + (tu && tu.backend === "hybrid" ? " CPU + GPU will use " + meshNgl(m, tu) + "." : "")) + '</p>';
  if (tu && (key === "cores" || key === "threads")) body += '<p class="x-muted">' + esc(("Now: threads " + tu.threads + ", cores " + (tu.cores || "all") + ".")) + '</p>';
  closeHelp();
  const w = document.createElement("div"); w.id = "xhelp";
  w.innerHTML = '<div class="x-hdim"></div><div class="x-hpop" role="dialog"><div class="x-hhead"><b>' + esc(d[0]) + '</b><button type="button" class="x-ib sm" id="xhclose" aria-label="' + esc("Close") + '">✕</button></div><div class="x-hbody">' + body + '</div></div>';
  document.body.appendChild(w);
  w.querySelector(".x-hdim").onclick = closeHelp; w.querySelector("#xhclose").onclick = closeHelp;
}
function closeHelp() { const w = document.getElementById("xhelp"); if (w) w.remove(); }

function bind() {
  const $ = function (id) { return document.getElementById(id); };
  const on = function (id, fn) { const el = $(id); if (el) el.onclick = fn; };
  document.querySelectorAll("[data-open]").forEach(function (b) {
    const id = b.getAttribute("data-open"); let t = 0;   /* t: the long-press timer of this button */
    const pressed = function () { return rowMenuAt >= rowDownAt && rowDownAt > 0; };   /* this press already opened or closed a menu */
    const menu = function () { clearTimeout(t); t = 0; if (pressed()) return; rowMenuAt = Date.now(); haptic(); rowMenu = rowMenu === id ? null : id; paint(); };
    b.addEventListener("pointerdown", function () { rowDownAt = Date.now(); clearTimeout(t); t = setTimeout(menu, 480); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (e) { b.addEventListener(e, function () { clearTimeout(t); t = 0; }); });
    b.addEventListener("contextmenu", function (e) { e.preventDefault(); menu(); });
    b.onclick = function () { if (pressed()) { rowDownAt = 0; return; } drawerOpen = false; rowMenu = null; view = { name: "room", id: id }; draft = ""; paint(); };
  });
  document.querySelectorAll("[data-xren]").forEach(function (b) { b.onclick = function () {
    const c = chats.find(function (x) { return x.id === b.getAttribute("data-xren"); }); if (!c) return;
    mfPrompt("Rename chat", c.title || "").then(function (n) { n = String(n || "").trim(); if (!n) return; c.title = n.slice(0, 60); c.named = true; saveChats(chats); rowMenu = null; paint(); });
  }; });
  document.querySelectorAll("[data-xexp]").forEach(function (b) { b.onclick = function () { exportChat(b.getAttribute("data-xexp")); }; });
  document.querySelectorAll("[data-xdel]").forEach(function (b) { b.onclick = function () {
    const id = b.getAttribute("data-xdel"), at = chats.findIndex(function (x) { return x.id === id; }); if (at < 0) return;
    if (busy && id === view.id) { toast("This reply is still running."); return; }
    clearTimeout(undoChat && undoChat.timer);
    undoChat = { chat: chats[at], at: at, open: id === view.id, timer: setTimeout(function () { undoChat = null; paint(); }, 5000) };
    chats.splice(at, 1); saveChats(chats); rowMenu = null;
    if (undoChat.open) view = { name: "room", id: "" };
    paint();
  }; });
  on("xundo", function () {
    if (!undoChat) return; clearTimeout(undoChat.timer);
    chats.splice(Math.min(undoChat.at, chats.length), 0, undoChat.chat); saveChats(chats);
    if (undoChat.open) view = { name: "room", id: undoChat.chat.id };
    undoChat = null; paint();
  });
  document.querySelectorAll("[data-xdoctor]").forEach(function (b) { b.onclick = function () { doctorSend(Number(b.getAttribute("data-xdoctor"))); }; });
  document.querySelectorAll("[data-xcopymsg]").forEach(function (b) { b.onclick = function () {
    const c = curChat(), m = c && c.messages[Number(b.getAttribute("data-xcopymsg"))]; if (!m) return;
    try { MeridianPhone.clip(m.role === "user" ? (m.shown != null ? m.shown : m.content) : visibleText(m.content)); } catch (e) { toast("Copy did not work"); return; }
    b.classList.add("done"); b.lastChild.textContent = "Copied";
    setTimeout(function () { b.classList.remove("done"); b.lastChild.textContent = "Copy"; }, 1200);
  }; });
  const supportmail=document.getElementById("supportmail");
  if(supportmail) supportmail.onclick=function(){
    try { MeridianPhone.open("mailto:kalyx.solutions@proton.me?subject=Meridian%20Chat%20support"); }
    catch(e) { toast("Mail did not open"); }
  };
  document.querySelectorAll("[data-seat]").forEach(b=> b.onclick=()=>{
    cfg.activeSeat=b.getAttribute("data-seat");
    const s=activeSeat();
    if(s){ cfg.mode=s.mode||cfg.mode; cfg.provider=s.provider||cfg.provider; if(s.mode!=="local" && s.model) cfg.model=s.model; }
    saveCfg(cfg); paint();
  });
  document.querySelectorAll("[data-open-pkg]").forEach(b=> b.onclick=()=> openPkg(b.getAttribute("data-open-pkg")));
  document.querySelectorAll("[data-stay]").forEach(b=> b.onchange=()=>{
    const id=b.getAttribute("data-stay");
    cfg.seats.forEach(function(s){ if(s.id===id) s.stay=!!b.checked; });
    saveCfg(cfg);
  });
  const seatAdd=document.getElementById("seat-add");
  if(seatAdd) seatAdd.onclick=()=>{
    const el=document.getElementById("seat-name");
    const name=(el&&el.value||"").trim();
    if(!name) { toast("Type a name for the seat first"); if (el) el.focus(); return; }   /* 2.6.58: an empty Add says why (pagesweep) */
    const cur=activeSeat()||{};
    cfg.seats.push(normalizeSeat({ id:uid(), name:name.slice(0,32), stay:true, mode:cur.mode||cfg.mode, provider:cur.provider||cfg.provider, model:cur.mode==="local"?"":(cur.model||cfg.model||"") }));
    saveCfg(cfg); paint();
  };
  if (xsheet === "tfiles" && window.MeridianStorage) MeridianStorage.wire();
  if (xsheet === "adapters" && window.MeridianAdapterPage) MeridianAdapterPage.wire();
  const txUp=document.getElementById("tx-up");
  if(txUp) txUp.onclick=()=>{
    if(termuxCwd==="$HOME") return;
    const parts=termuxCwd.split("/");
    parts.pop();
    const next=parts.join("/");
    termuxCwd = !next || next==="$HOME" ? "$HOME" : next;
    loadTermux();
  };
  const txRefresh=document.getElementById("tx-refresh");
  if(txRefresh) txRefresh.onclick=()=>{ termuxState.file=null; loadTermux(); };
  const txAllow=document.getElementById("tx-allow");
  if(txAllow) txAllow.onclick=()=>{
    let r="";
    try{ r=String(MeridianPhone.askTermuxPermission()); }catch(e){ r=String(e&&e.message||e); }
    toast(r==="granted"?"Termux allowed":r==="missing"?"Termux is not installed":"Termux: "+r);
  };
  const txBack=document.getElementById("tx-back");
  if(txBack) txBack.onclick=()=>{ termuxState.file=null; termuxState.text=""; paint(); };
  document.querySelectorAll("[data-tx]").forEach(b=> b.onclick=()=>{
    const name=b.getAttribute("data-tx");
    if(!termuxSafe(name)) return;
    if(name.endsWith("/")){ termuxCwd=termuxJoin(name); loadTermux(); return; }
    openTermuxFile(termuxJoin(name));
  });
  document.querySelectorAll("[data-smode]").forEach(b=> b.onclick=()=>{
    const id=b.getAttribute("data-sid");
    const mode=b.getAttribute("data-smode")==="local"?"local":"online";
    cfg.seats.forEach(function(s){ if(s.id===id) s.mode=mode; });
    saveCfg(cfg); paint();
  });
  document.querySelectorAll("[data-sprov]").forEach(el=> el.onchange=()=>{
    const id=el.getAttribute("data-sprov");
    cfg.seats.forEach(function(s){
      if(s.id!==id) return;
      s.provider=el.value;
      if(!s.model) s.model=provById(s.provider).model||"";
    });
    saveCfg(cfg);
  });
  document.querySelectorAll("[data-smodel]").forEach(el=> el.onchange=()=>{
    const id=el.getAttribute("data-smodel");
    cfg.seats.forEach(function(s){ if(s.id===id && s.mode!=="local") s.model=el.value.trim(); });
    saveCfg(cfg);
  });
  const vpnSave=document.getElementById("vpn-save");
  if(vpnSave) vpnSave.onclick=()=>{
    const el=document.getElementById("vpn-conf");
    const text=el?el.value:"";
    if(!text.trim()){ toast("Paste a config first"); return; }
    if(text.length>12000){ toast("That config is too long to send through Termux"); return; }
    if(text.indexOf("\u0000")>=0){ toast("That text is not a config"); return; }
    let raw="";
    try{ raw=String(MeridianPhone.writeFile("$HOME/meridian-vpn.conf", text)); }
    catch(e){ raw=String(e&&e.message||e); }
    if(el) el.value="";
    if(/not installed|outside the Termux home|already running|exit 1/.test(raw)) toast(raw.split("\n")[0]||"Termux did not write the file");
    else toast("Saved in the Termux home. Chat did not start a tunnel.");
  };
  const vpnSet=document.getElementById("vpn-settings");
  if(vpnSet) vpnSet.onclick=()=>{ try{ MeridianPhone.openDeviceSettings(""); }catch(e){ toast("Settings did not open"); } };
  const send=document.getElementById("send");
  const ta=document.getElementById("draft");
  if(ta) ta.oninput=()=>{ draft=ta.value; if (draft.length > 1) chatCall("typing"); };
  if(send) send.onclick=()=>{ haptic(); doSend(); };   /* J7 a light tap on Send (Android's touch-feedback setting and Chat's own decide) */
  const stop=document.getElementById("stop");
  const xst = document.getElementById("xstatus"); if (xst) xst.onclick = function () { const S = MeridianPage.need("steps.sheet"), r = S && S.runs().filter(function (x) { return x.engine === "Chat"; })[0]; if (r) S.diagram(r.id); };
  if(stop) stop.onclick=()=>{ if(!busy) return; userStop = true; try { if (typeof cancelPageFetches === "function") cancelPageFetches(); else MeridianPhone.cancelFetches(); } catch (e) {} if(live && live.id) cancelTurn(live.id); if(live) { live.status="Stopping…"; paintLive(); } else toast("Stopping after the current preparation step…"); };
  const provSel=document.getElementById("cfg-prov");
  if(provSel) provSel.onchange=()=>{
    const mEl=document.getElementById("cfg-model"); if(mEl && mEl.value.trim()) cfg.models[cfg.provider]=mEl.value.trim();
    cfg.provider=provSel.value;
    const seatNow=activeSeat();
    if(seatNow && seatNow.mode!=="local"){ seatNow.provider=cfg.provider; seatNow.model=provModel(cfg.provider); }
    saveCfg(cfg); refreshKeyFlag(); paint();
  };
  wireProvLinks(document.getElementById("provinfo"));
  ["cfg-url","cfg-model","cfg-modellist","cfg-cap","cfg-quality","cfg-budget","cfg-icm","cfg-vpn"].forEach(function(id){ const el=document.getElementById(id); if(el) el.onchange=function(){ saveOnline(false); }; });
  const sav=document.getElementById("savecfg");
  if(sav) sav.onclick=()=> saveOnline(true);
  const lm=document.getElementById("loadmodels");
  if(lm) lm.onclick=function(){
    const off = window.MeridianOffline ? MeridianOffline("https://openrouter.ai/") : ""; if (off) { toast(off); return; }
    let res={}; try{ res=JSON.parse(String(MeridianPhone.openRouterModels()||"{}")); }catch(e){ toast("Model catalog failed"); return; }
    const sel=document.getElementById("cfg-modellist"); if(!sel) return;
    sel.innerHTML=res.ok ? "" : "<option>Could not load models</option>";
    (res.models||[]).forEach(function(m){ const o=document.createElement("option"); o.value=m.id; o.textContent=m.name||m.id; sel.appendChild(o); });
  };
  on("xmenu", function () { drawerOpen = true; haptic(); paint(); });
  { const xp = document.getElementById("xport"); if (xp) xp.onchange = function () { X.workPort = Number(xp.value); saveX(); haptic(); paint(); }; }
  on("xdim", function () { drawerOpen = false; paint(); });
  on("xsdim", function () { xsheet = null; paint(); });
  on("xsclose", function () { xsheet = null; paint(); });
  on("xplus", function () { xsheet = "plus"; paint(); });
  on("xlibsync", function () { syncLibrary(); });
  on("xlibopen", function () { try { MeridianPhone.openTermux(); } catch (e) {} });
  document.querySelectorAll("[data-xcopycmd]").forEach(function (b) { b.onclick = function () { try { MeridianPhone.clip(b.getAttribute("data-xcopycmd")); toast("Copied. Paste it in Termux"); } catch (e) {} }; });
  on("xwebonce", function () { webOnce = true; xsheet = null; paint(); const ta = $("draft"); if (ta) ta.focus(); });
  const xeng = $("xengine");
  if (xeng) xeng.onchange = function () { document.querySelectorAll("[data-xeng]").forEach(function (d) { d.hidden = d.getAttribute("data-xeng") !== xeng.value; }); };
  on("xwebsave", function () {
    const L = WEB_COPY; const val = function (id) { return (($(id) || {}).value || "").trim(); };
    const eng = val("xengine") || "ddg"; const sx = val("xsearx"), cu = val("xcustom"), bk = val("xbrave");
    if (eng === "searx" && !/^https?:\/\//.test(sx)) { toast(L.needSearx); return; }
    if (eng === "custom" && !/^https?:\/\/.*\{q\}/.test(cu)) { toast(L.needUrl); return; }
    X.web = val("xwebmode") || "auto"; X.engine = eng; delete X.googleKey; delete X.googleCx;   /* the removed engine's key goes with it */
    if ($("xsearx")) X.searxUrl = sx;
    if ($("xcustom")) X.customUrl = cu;
    if (bk) X.braveKey = bk;
    saveX(); xsheet = null; toast(L.savedToast); paint();
  });
  on("xbraveclear", function () { X.braveKey = ""; saveX(); paint(); });
  on("xbraveimport", function () {
    let t = ""; try { t = String(MeridianPhone.readFile("$HOME/.meridian/keys.env")); } catch (e) {}
    const m = t.match(/BRAVE_API_KEY\s*=\s*["']?([A-Za-z0-9_\-]{10,})/);
    if (m) { X.braveKey = m[1]; saveX(); toast("Brave key imported"); paint(); } else toast("No BRAVE_API_KEY in ~/.meridian/keys.env");
  });
  document.querySelectorAll("[data-xrun]").forEach(function (b) { b.onclick = function () { runTermux({ cmd: b.getAttribute("data-xrun"), nativeOnly: true }); }; });
  document.querySelectorAll("[data-xurl]").forEach(function (b) { b.onclick = function () {
    var u = b.getAttribute("data-xurl") || "";
    if (!/^https?:\/\//i.test(u)) { toast("Only http and https links can be opened"); return; }
    try { MeridianPhone.open(u); } catch (e) {}
  }; });
  /* 3.0.00: tap the route chip to tell Chat what the message really was; the router learns it and Core gets the outcome */
  document.querySelectorAll("[data-xroute]").forEach(function (b) { b.onclick = function () { routePick(Number(b.getAttribute("data-xroute"))); }; });
  /* 3.0.00: the model's own English under a translated answer */
  document.querySelectorAll("[data-xorig]").forEach(function (b) { b.onclick = function () { const c = curChat(), m = c && c.messages[Number(b.getAttribute("data-xorig"))]; if (m) { m.showEn = !m.showEn; paint(); } }; });
  document.querySelectorAll("[data-xkmodel]").forEach(function (b) { b.onclick = function () {
    const c = curChat(), i = Number(b.getAttribute("data-xkmodel")), m = c && c.messages[i], q = c && c.messages[i - 1];
    if (!m || !q || m.kanswerDone || busy) return;
    ChatMind.knowledgeResult(m.kanswer, 0); m.kanswerDone = true; saveChats(chats);
    xForceModel = true; draft = q.content; sendMessage();
  }; });
  on("xtrun", function () {
    if (tcLinked()) { try { MeridianFamilyUi.checkTermux(true); } catch (e) {} return; }
    /* the family's one connect (front/shell mshell.js): Core's when Core is here, else the one line from Chat's bridge */
    let r = ""; try { r = String(MeridianFamilyUi.connectTermux()); } catch (e) { r = ""; }
    if (r === "missing") { tc.step = "missing"; paint(); return; }
    if (r === "busy" || r === "core") return;
    tc.step = "waiting"; paint();
  });
  on("xask", function () {
    if (busy) { toast("This reply is still running."); return; }
    if (!curChat()) openNewChat();
    xsheet = null; sayHere("How much RAM, CPU and GPU do I have, and which model fits this phone best?", window.PhonePage ? PhonePage.report() : phoneFacts(readPhone()));
  });
  if (window.PhonePage) PhonePage.wire();
  if (window.ModelLab && xsheet === "lab") ModelLab.wire();
  if (window.MeridianConnectors) MeridianConnectors.wire();   /* the Phone page and Fit check (phone-page.js): live readings only while on screen */
  const useLocal = function (m) {
    if (busy) { toast("Wait for the answer to finish"); return; }
    setChoice("local"); X.mesh.lock = m ? m.id : ""; saveX();
    paint();
    if (!m) { toast("Auto: the smallest model that can answer"); return; }
    if (X.mesh.loaded === m.id) { toast(m.name + " is answering"); return; }
    toast("Loading " + m.name + "…");
    meshLoad(m).then(function (r) { paint(); toast(r.ok ? m.name + " is ready" : String(r.msg).split("\n")[0]); });
  };
  window.__useLocal = useLocal;
  on("ximport", function () { MeridianPort.banner("import"); });
  on("xwipe", function () { mfConfirm("Delete all chats?", { ok: "Delete", danger: true }).then(function (ok) { if (!ok) return; chats = []; saveChats(chats); xsheet = null; openNewChat(); toast("All chats deleted"); }); });
  on("xtools", function () { xsheet = proj() ? "projects" : "plus"; paint(); });
  on("xfreeram", function () { releaseRam(); });
  on("xmic", function () { listening ? stopVoice() : startVoice(); });
  const s = $("xsearch"); if (s) { s.oninput = function () { xsearch = s.value; const pos = s.selectionStart; paint(); const s2 = $("xsearch"); if (s2) { s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (e) {} } }; }
  document.querySelectorAll("[data-xgo]").forEach(function (b) {
    b.onclick = function () {
      const k = b.getAttribute("data-xgo"); drawerOpen = false;
      if (k === "new") { xsheet = null; openNewChat(); return; }
      if (k === "tfiles") { xsheet = k; loadTermux(); return; }
      if (k === "settings") { xsheet = "settings"; paint(); return; }
      if (k === "kpack") { xsheet = null; paint(); openPack(""); return; }
      if (k === "termux") { tc.step = ""; xsheet = "tconnect"; paint(); return; }
      if (k === "cluster") { xsheet = null; paint(); try { MeridianClusterSwitch.open(); } catch (e) {} return; }
      xsheet = k; paint();
    };
  });
  document.querySelectorAll("[data-xshelf]").forEach(function (b) {
    b.onclick = function () {
      const k = b.getAttribute("data-xshelf"); openDrawer = openDrawer === k ? "" : k;
      try { localStorage.setItem("x-shelf", openDrawer); } catch (e) { }
      paint();
    };
  });
  document.querySelectorAll("[data-xnews]").forEach(function (b) {
    b.onclick = function () {
      const k = b.getAttribute("data-xnews");
      if (k === "fetch") { try { MeridianPhone.openScreen("com.meridian.nullcloud", "radar"); } catch (e) { toast("NullCloud did not open. Install NullCloud to collect the news."); } return; }
      const x = morningItems()[+k]; if (x) newsAsk(x);
    };
  });
  document.querySelectorAll("[data-xnav]").forEach(function (b) {
    b.onclick = function () {
      const k = b.getAttribute("data-xnav"); drawerOpen = false;
      haptic();
      xsheet = k === "chat" ? null : k; paint();
    };
  });
  document.querySelectorAll("[data-xopen]").forEach(function (b) { b.onclick = function () { xsheet = b.getAttribute("data-xopen"); paint(); }; });
  document.querySelectorAll("[data-xrm]").forEach(function (b) { b.onclick = function () { pendingAtt.splice(Number(b.getAttribute("data-xrm")), 1); paint(); }; });
  document.querySelectorAll("[data-xpick]").forEach(function (b) { b.onclick = function () { pick(b.getAttribute("data-xpick")); }; });
  document.querySelectorAll("[data-copy]").forEach(function (b) { b.onclick = function () { try { MeridianPhone.clip(b.getAttribute("data-copy")); toast("Copied"); } catch (e) {} }; });
  /* 3.0.38 the empty chat's shortcuts: Tweaks › Ports, llama.cpp, Framework, or the projects */
  document.querySelectorAll("[data-xstart]").forEach(function (b) { b.onclick = function () { startWith(b.getAttribute("data-xstart")); }; });
  document.querySelectorAll("[data-xshort]").forEach(function (b) { b.onclick = function () { const g = b.getAttribute("data-xshort"); drawerOpen = false; if (g === "projects") xsheet = "projects"; else { PhonePage.section(g); xsheet = "phone"; } paint(); }; });
  document.querySelectorAll("[data-xprompt]").forEach(function (b) { b.onclick = function () { const p = X.prompts.find(function (x) { return x.id === b.getAttribute("data-xprompt"); }); if (!p) return; draft = (draft ? draft + "\n" : "") + p.text; xsheet = null; paint(); const ta = $("draft"); if (ta) ta.focus(); }; });
  // projects
  on("xpnew", function () { mfPrompt("Project name", "").then(function (n) { n = String(n || "").trim(); if (!n) return; const p = { id: uid(), name: n.slice(0, 40), instructions: "", files: [] }; X.projects.push(p); X.activeProject = p.id; saveX(); paint(); }); });
  on("xpnone", function () { X.activeProject = ""; saveX(); paint(); });
  document.querySelectorAll("[data-xpact]").forEach(function (b) { b.onclick = function () { X.activeProject = b.getAttribute("data-xpact"); saveX(); toast("Project active"); paint(); }; });
  document.querySelectorAll("[data-xpdel]").forEach(function (b) { b.onclick = function () { mfConfirm("Delete this project? Its chats stay.", { ok: "Delete", danger: true }).then(function (ok) { if (!ok) return; const id = b.getAttribute("data-xpdel"); X.projects = X.projects.filter(function (p) { return p.id !== id; }); if (X.activeProject === id) X.activeProject = ""; saveX(); paint(); }); }; });
  document.querySelectorAll("[data-xpinst]").forEach(function (t) { t.onchange = function () { const p = X.projects.find(function (x) { return x.id === t.getAttribute("data-xpinst"); }); if (p) { p.instructions = t.value; saveX(); } }; });
  document.querySelectorAll("[data-xpfile]").forEach(function (b) { b.onclick = function () { xattachTarget = b.getAttribute("data-xpfile"); pick("file"); }; });
  document.querySelectorAll("[data-xpunfile]").forEach(function (b) { b.onclick = function () { const v = b.getAttribute("data-xpunfile").split("|"); const p = X.projects.find(function (x) { return x.id === v[0]; }); if (p) { p.files = (p.files || []).filter(function (f) { return f !== v[1]; }); saveX(); paint(); } }; });
  // instructions
  on("xtrainexp", function () { trainExport(); });
  on("xinstsave", function () {
    X.me = !!(($("xme") || {}).checked); X.online = !!(($("xonline") || {}).checked); X.icm = !!(($("xicm") || {}).checked); X.instructions = ($("xinst") || {}).value || ""; X.tone = ($("xtone") || {}).value || "";
    const te = $("xteach"); if (te && !te.disabled) X.teacher = !!te.checked;
    const ts = $("xteachseat"); if (ts) X.teacherSeat = ts.value || "";
    const tb = $("xteachbg"); if (tb) X.teacherBg = !!tb.checked;
    saveX(); xsheet = null; toast(X.teacher && !X.me ? "Saved. The teacher fixes failures in Me mode only: turn Me mode on too" : "Instructions saved"); paint();
  });
  // memory
  on("xmemadd", function () { const v = (($("xmemnew") || {}).value || "").trim(); if (!v) { toast("Type the fact first"); const f = $("xmemnew"); if (f) f.focus(); return; } X.memory.push(v.slice(0, 300)); saveX(); paint(); });
  document.querySelectorAll("[data-xmemdel]").forEach(function (b) { b.onclick = function () { X.memory.splice(Number(b.getAttribute("data-xmemdel")), 1); saveX(); paint(); }; });
  // files
  document.querySelectorAll("[data-xfatt]").forEach(function (b) { b.onclick = function () { const f = X.files.find(function (x) { return x.id === b.getAttribute("data-xfatt"); }); if (f && !pendingAtt.some(function (a) { return a.id === f.id; })) pendingAtt.push(f); xsheet = null; paint(); }; });
  document.querySelectorAll("[data-xfdel]").forEach(function (b) { b.onclick = function () { const id = b.getAttribute("data-xfdel"); X.files = X.files.filter(function (f) { return f.id !== id; }); X.projects.forEach(function (p) { p.files = (p.files || []).filter(function (f) { return f !== id; }); }); fdel(id); saveX(); paint(); }; });
  // prompts
  on("xpradd", function () { const t = (($("xprt") || {}).value || "").trim(), x = (($("xprx") || {}).value || "").trim(); if (!t || !x) { toast("Add a title and the text"); return; } X.prompts.push({ id: uid(), title: t.slice(0, 60), text: x }); saveX(); paint(); });
  on("xprfromdraft", function () { mfPrompt("Title for this prompt", (draft || "").slice(0, 40)).then(function (t) { t = String(t || "").trim(); if (!t) return; X.prompts.push({ id: uid(), title: t.slice(0, 60), text: draft }); saveX(); paint(); }); });
  document.querySelectorAll("[data-xprdel]").forEach(function (b) { b.onclick = function () { X.prompts = X.prompts.filter(function (p) { return p.id !== b.getAttribute("data-xprdel"); }); saveX(); paint(); }; });
  // mesh
  const mon = $("xmeshon"); if (mon) mon.onchange = function () { setChoice(mon.checked ? "local" : ""); paint(); };
  const oon = $("xonlineon"); if (oon) oon.onchange = function () { setChoice(oon.checked ? "online" : ""); paint(); };

  document.querySelectorAll("[data-xgo2]").forEach(function (b) { b.onclick = function () { xsheet = b.getAttribute("data-xgo2"); paint(); }; });
  const fck = $("xfitctk"); if (fck) { fck.value = fitUi.ctk; fck.onchange = function () { fitUi.ctk = fck.value; paint(); }; }
  document.querySelectorAll("[data-xfitmeta]").forEach(function (b) { b.onclick = function () { const m = X.mesh.models[Number(b.getAttribute("data-xfitmeta"))]; if (m) fitReadMeta(m); }; });
  document.querySelectorAll("[data-xfittest]").forEach(function (b) { b.onclick = function () { const v = b.getAttribute("data-xfittest").split("|"); const m = X.mesh.models[Number(v[0])]; if (m) fitTest(m, Number(v[1]), v[2]); }; });
  const mlk = $("xmeshlock"); if (mlk) mlk.onchange = function () { X.mesh.lock = mlk.value; saveX(); paint(); };
  const mdir = $("xmeshdir"); if (mdir) mdir.onchange = function () { X.mesh.dir = mdir.value.trim().replace(/\/+$/, ""); X.mesh.loaded = ""; saveX(); };
  /* the open model card sits over the whole screen: moved out of the sheet (a fixed box inside a scrolled sheet is drawn inside it) */
  if (!xsheet) meshTileOpen = "";   /* a closed sheet closes the model's card too */
  const tsh = document.querySelector(".x-sheet .x-tilesheet"), appRoot = document.getElementById("app"); if (tsh && appRoot) appRoot.appendChild(tsh);
  document.querySelectorAll("[data-xmtile]").forEach(function (b) { b.onclick = function () { meshTileOpen = b.getAttribute("data-xmtile"); paint(); const sh = document.querySelector(".x-tilesheet"); if (sh) sh.scrollTop = 0; }; });
  document.querySelectorAll("[data-xfold]").forEach(function (b) { b.onclick = function () { const k = b.getAttribute("data-xfold"); X.drawerFold = X.drawerFold || {}; X.drawerFold[k] = !X.drawerFold[k]; saveX(); paint(); }; });
  document.querySelectorAll("[data-xmtune]").forEach(function (b) { b.onclick = function () { X.autotune = X.autotune || {}; X.autotune.pick = b.getAttribute("data-xmtune"); X.tweaksSec = "auto"; meshTileOpen = ""; saveX(); paint(); }; });
  document.querySelectorAll("[data-xmtileclose]").forEach(function (b) { b.onclick = function () { meshTileOpen = ""; paint(); }; });
  document.querySelectorAll("[data-xmon]").forEach(function (c) { c.onchange = function () {
    const m = X.mesh.models[Number(c.getAttribute("data-xmon"))]; if (!m) return;
    const ch = meshChat();
    if (ch) { const o = {}; meshModels().forEach(function (x) { o[x.id] = modelOn(x); }); o[m.id] = c.checked; ch.meshOn = o; saveChats(chats); toast("Saved for this chat"); }
    else { m.on = c.checked; saveX(); }
    paint();
  }; });
  on("xmeshdef", function () { meshModels().forEach(function (m) { m.on = modelOn(m); }); saveX(); toast("Default saved for new chats"); paint(); });
  on("xmeshreset", function () { const ch = meshChat(); if (ch) { delete ch.meshOn; saveChats(chats); } paint(); });
  document.querySelectorAll("[data-xmdel]").forEach(function (b) { b.onclick = function () { const i = Number(b.getAttribute("data-xmdel")); const m = X.mesh.models[i]; if (!m) return; mfConfirm(("Remove " + m.name + " from the mesh? The file stays on the phone."), { ok: "Remove", danger: true }).then(function (ok) { if (!ok) return; meshDrop(m).then(function (r) { toast(r.why); paint(); }); }); }; });
  document.querySelectorAll("[data-xmload]").forEach(function (b) { b.onclick = function () { if (busy) { toast("Wait for the answer to finish"); return; } const m = X.mesh.models[Number(b.getAttribute("data-xmload"))]; if (!m) return; toast("Loading " + m.name + "…"); meshLoad(m).then(function (r) { paint(); toast(r.ok ? m.name + " is ready" : String(r.msg).split("\n")[0]); }); }; });
  const tuneSet = function (k, v) { X.mesh.tune = Object.assign({}, X.mesh.tune || {}, (function () { const o = {}; o[k] = v; return o; })()); saveX(); };
  const ma = $("xmauto"); if (ma) ma.onchange = function () { tuneSet("auto", ma.checked); };
  const mf = $("xmfree"); if (mf) mf.onchange = function () { tuneSet("freeRam", mf.checked); };
  const mSet = meshSet;
  document.querySelectorAll("[data-xmt]").forEach(function (el) { el.onchange = function () { const v = el.getAttribute("data-xmt").split("|"); if (v[1] === "cores") { const cv = el.value.replace(/\s+/g, ""), nC = (readPhone().cores || []).length, nums = cv.match(/\d+/g) || [];
      if (cv && !/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(cv)) { toast("Write cores like 6-8 or 4,5,6"); return; }
      if (nC && nums.some(function (n) { return Number(n) >= nC; })) { toast("This phone has cores 0-" + (nC - 1) + "."); return; }
      el.value = cv; }
    fwSyncSoon();
    if (mSet(Number(v[0]), v[1], el.value.trim())) return; if (v[1] === "params" || v[1] === "name" || v[1] === "backend") paint(); else toast("Saved. Applies on the next load of this model."); }; });
  document.querySelectorAll("[data-xmthink]").forEach(function (c) { c.onchange = function () { mSet(Number(c.getAttribute("data-xmthink")), "think", c.checked); toast("Saved. Applies on the next load."); }; });
  document.querySelectorAll("[data-xmjob]").forEach(function (b) { b.onclick = function () { const v = b.getAttribute("data-xmjob").split("|"); const m = X.mesh.models[Number(v[0])]; if (!m) return; const j = Number(v[1]); const js = jobsOf(m).slice(); const k = js.indexOf(j); if (k >= 0) js.splice(k, 1); else js.push(j); m.jobs = js.sort(); m.jobsManual = true; saveX(); paint(); }; });
  if (document.querySelector("[data-xmbench]")) setTimeout(autoSizeNext, 800);
  /* 3.0.00 speculative decoding on and off, and the thread sweep (Tweaks: llama.cpp, CPU) */
  document.querySelectorAll("[data-xmspec]").forEach(function (b) { b.onclick = function () { const m = X.mesh.models[Number(b.getAttribute("data-xmspec"))]; if (m) specTest(m); }; });
  document.querySelectorAll("[data-xmsweep]").forEach(function (b) { b.onclick = function () { const m = X.mesh.models[Number(b.getAttribute("data-xmsweep"))]; if (m) sweepRun(m); }; });
  document.querySelectorAll("[data-xmbench]").forEach(function (b) { b.onclick = function () {
    const m = X.mesh.models[Number(b.getAttribute("data-xmbench"))]; if (!m) return;
    if (busy) { toast("Wait for the answer to finish"); return; }
    if (benchBusy) { toast("A speed test is already running"); return; }
    b.disabled = true; b.textContent = "Testing…";
    benchRun(m).then(paint);
  }; });
  on("xmscan", function () { scanModels(""); });
  if (xsheet === "phone") wireHf();
  on("xmlookgo", function () { scanModels((($("xmlook") || {}).value || "")); });
  document.querySelectorAll("[data-xmxfer]").forEach(function (b) { b.onclick = function () { const q = b.getAttribute("data-xmxfer").split("|"); const x = X.mesh.xfer; if (x && x.busy) { toast("Wait, a file is still being moved"); return; } X.mesh.xfer = { i: Number(q[0]), op: q[1] }; paint(); }; });
  document.querySelectorAll("[data-xmxpick]").forEach(function (b) { b.onclick = function () { const d = $("xmxdest"); if (d) d.value = b.getAttribute("data-xmxpick"); }; });
  on("xmxgo", function () { const x = X.mesh.xfer; if (x) xferModel(x.i, x.op, (($("xmxdest") || {}).value || "")); });
  on("xmxno", function () { X.mesh.xfer = null; paint(); });
  document.querySelectorAll("[data-xmaddscan]").forEach(function (b) { b.onclick = function () { const f = ((X.mesh.scan || {}).list || [])[Number(b.getAttribute("data-xmaddscan"))]; if (f) addModel(f.path, "", f.bytes); }; });
  on("xmadd", function () { addModel((($("xmfile") || {}).value || ""), (($("xmmm") || {}).value || "")); });
  // skills
  document.querySelectorAll("[data-xskill]").forEach(function (c) { c.onchange = function () { X.skills[c.getAttribute("data-xskill")] = c.checked; saveX(); }; });
  // composer: autosize, Enter is a new line (phone keyboards)
  if (ta) { const fit = function () { ta.style.height = "auto"; ta.style.height = Math.min(116, ta.scrollHeight) + "px"; }; ta.addEventListener("input", fit); fit(); }
}
/* a large mixture that is running reads the rules as soon as Chat is open, not only when the owner begins to type: half a minute for
   the first question. A model that is not running is not started for this. */
if (typeof setTimeout === "function") setTimeout(function () {
  const P = window.MeridianPortWin, S = window.MeridianPreset, m = X.mesh && modelBy(X.mesh.loaded);
  try { if (m && S && S.slow(m) && P && P.state(MAIN_PORT).k === "up") chatCall("typing"); } catch (e) { /* the port is not known yet: it reads when he types */ }
}, 2500);
