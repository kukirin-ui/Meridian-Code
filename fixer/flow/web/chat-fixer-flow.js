/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */
   /* Chat's requests port */
/* Meridian Doctor: an answer with a plan of recipe ids gets "Run in Parallel"; the plan waits in Parallel's inbox in Core,
   Parallel runs it step by step after approval, and the result comes back into this chat. */
function doctorPlan(m) { if (!window.MeridianDoctor || !m || m.role !== "assistant") return null; const p = MeridianDoctor.parsePlan(m.content); return p.ids.length ? p : null; }
function doctorBtn(m, i) {
  const p = doctorPlan(m); if (!p) return "";
  const d = m.doctor || {};
  return '<div class="x-btns"><button type="button" class="x-btn' + (d.sent ? " ghost" : "") + '" data-xdoctor="' + i + '">' + (d.sent ? "Sent to Parallel · run again" : "Run in Parallel") + ' (' + p.ids.length + ' step' + (p.ids.length === 1 ? "" : "s") + ')</button></div>'
    + (p.unknown.length ? '<p class="x-muted">Not in the library, left out: ' + esc(p.unknown.join(", ")) + '</p>' : '');
}
/* a model's handoff to another Meridian app: one Open button per app (meridian-learn.js opens it on tap, never by itself) */
function openBtns(m) {
  try {
    if (!(m.open || []).length || !window.MeridianLearn) return "";
    const R = window.MeridianRoster, here = R ? m.open.filter(function (id) { return R.has(id); }) : m.open, gone = R ? m.open.filter(function (id) { return !R.has(id); }) : [];
    const names = gone.map(function (id) { const a = (R.apps || []).find(function (x) { return x.id === id; }); return a ? a.name : id; });
    return (here.length ? MeridianLearn.chipsHtml(here, { cls: "x-btn ghost", wrap: "x-btns" }) : "")
      + (names.length ? '<p class="x-muted">' + esc(names.join(", ") + " " + (names.length > 1 ? "are not installed on this phone." : "is not installed on this phone.")) + '</p>' : "");
  } catch (e) { return ""; }
}
function cmdBtns(m) {
  if (!(m.cmds || []).length) return "";
  return '<div class="x-btns">' + m.cmds.map(function (c) { return '<button type="button" class="x-btn ghost" data-xruncmd="' + esc(c) + '">' + esc("Run " + c) + '</button>'; }).join("") + '</div>';
}
function doctorSend(i) {
  const c = curChat(), m = c && c.messages[i], p = doctorPlan(m); if (!p) return;
  if (!window.MeridianData) { toast("Meridian Core is needed to send the plan to Parallel."); return; }
  const note = String(m.content || "").replace(/```[\s\S]*?```/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  const id = MeridianDoctor.sendPlan({ from: "chat", thread: c.id, ids: p.ids, note: note });
  if (!id) { toast("Could not reach Meridian Core."); return; }
  m.doctor = { id: id, sent: Date.now() }; saveChats(chats); paint();
  toast("Sent to Parallel. Approve each step there.");
}
function doctorResults() {
  if (!window.MeridianDoctor) return;
  const list = MeridianDoctor.inbox("chat", "doctor-result"); if (!list.length) return;
  list.forEach(function (r) {
    const c = chats.find(function (x) { return x.id === r.thread; }) || curChat(); if (!c) return;
    c.messages.push({ role: "assistant", seat: "Parallel", ts: Date.now(), content: "**Meridian Doctor in Parallel: " + (r.ok ? "fixed" : "not fixed yet") + "**\n\n" + r.text });
    c.updated = Date.now();
  });
  saveChats(chats); paint();
}
