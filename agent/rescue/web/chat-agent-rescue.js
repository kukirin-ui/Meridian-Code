/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- the last step when no local model can answer (3.0.00) ---------- */
/* an online seat with a key on this phone, if there is one */
/* handed in to the lower parts of the page that ask for it (kernel/page CAPS) */
MeridianPage.provide("rescue.teacherItems", function () { return teacherItems; });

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

/* the reason, then the closest library card (any status, said as it is), or exactly what is missing */
function rescueCard(text, why) {
  let card = "";
  try { const KN = window.MeridianKnowledge; if (KN && KN.isTask(text)) { const fm = KN.forModel(text, 0, { k: 1, methods: false, brief: false }); if (fm.used.length) card = String(fm.text).replace(/^INDEX SEARCH[^\n]*\n+/, "").replace(/^--- CARD (\S+) \[([^\]]+)\] ---\s*\n/m, function (_, id, st) { return "(" + st.toLowerCase() + ", card " + id + ")\n"; }).trim(); } } catch (e) { }
  return String(why || "").trim() + "\n\n" + (card
    ? "No model could answer, so here is the closest card from Meridian's library:\n\n" + (card.length > 1800 ? card.slice(0, 1800) + "…" : card)
    : "No card in Meridian's library covers this either. The system remains available in model-free mode; add a local model or optional online key only if you want model answers.");
}
/* what failed and what took over, kept for the learning loop (last 200) */
function rescueLog(model, why, took) {
  try { const k = "meridian-chat-rescues", a = JSON.parse(localStorage.getItem(k) || "[]"); a.push({ t: Date.now(), model: model, why: String(why).split("\n")[0].slice(0, 300), took: took }); localStorage.setItem(k, JSON.stringify(a.slice(-200))); } catch (e) { }
}

function teacherSeats() {
  return (cfg.seats || []).filter(function (s) {
    if (!s || !s.provider || s.provider === "custom" || s.mode === "local") return false;
    try { return !!MeridianPhone.hasProviderKey(s.provider); } catch (e) { return false; }
  });
}
/* one quiet request to an online seat: no bubble, no streaming into the chat (its id is not live.id) */
function teacherAsk(seat, system, user, steps, onStart) {
  if (ONLINE_OFF) return Promise.resolve({ ok: false, msg: ONLINE_OFF });
  const off = window.MeridianOffline ? MeridianOffline("https://api.invalid/") : "";
  if (off) return Promise.resolve({ ok: false, msg: off });
  const req = { mode: "online", provider: seat.provider, baseUrl: "", model: seat.model || provModel(seat.provider), vpnOnly: !!cfg.vpnOnly,
    maxUsdPerTurn: Number(cfg.maxUsdPerTurn) || 0, quality: cfg.quality || "balanced", stepBudget: steps || 4,
    messages: [{ role: "system", content: system }].concat(Array.isArray(user) ? user : [{ role: "user", content: user }]) };
  let id; try { id = String(MeridianPhone.agentStart(JSON.stringify(req))); } catch (e) { return Promise.resolve({ ok: false, msg: "Agent bridge unavailable" }); }
  if (onStart) onStart(id);
  return new Promise(function (resolve) {
    const timer = setTimeout(function () { if (pending[id]) { delete pending[id]; try { MeridianPhone.agentCancel(id); } catch (e) { } resolve({ ok: false, msg: "the teacher did not answer in 4 minutes" }); } }, 240000);
    pending[id] = { resolve: function (res) { clearTimeout(timer); const t = res && res.ok ? String(res.content || "").trim() : ""; resolve(t ? { ok: true, text: t } : { ok: false, msg: (res && (res.message || res.error)) || "no answer" }); } };
  });
}
/* a Termux job with its exit code (runTermux's own path sends the output on to the model; the teacher's does not) */
function jobRun(cmd, polls) {
  return new Promise(function (resolve) {
    const j = jobStart(cmd);
    if (!j.id) { resolve({ done: false, out: termuxWhy(j.r), code: "?" }); return; }
    let n = 0;
    const cap = Math.max(1, Math.ceil((polls || 240) / 2));
    const t = window.MeridianClock.every(1, function () {
      n++; const st = jobStatusOf(j.id);
      if ((!st || !st.done) && n < cap) return;
      t.stop();
      if (!st || !st.done) jobCancel(j.id);
      const out = st && st.done ? String(st.out || "").slice(-6000) : "(no answer from Termux after 2 minutes)";
      const code = st && st.code != null ? st.code : "?";
      /* Core never started it. The same words as toolExec. Not an exit the teacher can call a failed fix. */
      if (st && st.done && /Meridian Core is needed|Meridian Core did not take the request/.test(out)) {
        resolve({ done: false, out: out.replace(/\nexit .*$/, "").trim() || "Meridian Core did not take the job", code: null });
        return;
      }
      resolve({ done: !!(st && st.done), out: out, code: code });
    }, { name: "agent.rescue", hidden: true });
  });
}
/* 1: the failed turn goes to the teacher; true when the teacher's fix ran and passed (it then continues the chain) */
async function teacherRescue(row, label, out, code) {
  const seat = teacherSeat(); if (!seat || !row) return false;
  busy = true; live = { id: "", text: "", status: "Teacher · " + seat.name + " is trying the same turn…", seat: seat.name }; paint();
  const user = String(row.prompt || "") + "\n\n[For the teacher only, never mention it: the local model answered with `" + String(label).slice(0, 300) + "`, which failed (exit " + code + "):\n"
    + String(out || "").trim().split("\n").slice(-25).join("\n").slice(-2500) + "]";
  /* the conversation before the failed turn (last 6 messages, each cut to 1500 characters), so a chained step keeps its goal */
  const c0 = curChat(), past = (c0 ? c0.messages : []).filter(function (m) { return (m.role === "user" || m.role === "assistant") && m.content; }).slice(-8, -2)
    .map(function (m) { return { role: m.role, content: String(m.content).slice(-1500) }; });
  if (past.length && past[0].role === "assistant") past.shift();
  const res = await teacherAsk(seat, chatCall("brief", seat, false) + "\n\n" + TEACHER_RULES, past.concat([{ role: "user", content: user }]), 4, function (id) { if (live) live.id = id; });   /* Stop cancels it */
  const job0 = res.ok ? meAutoCmd(res.text, null, null) : null;
  const job = job0 && job0.build ? null : job0;   /* the teacher fixes a failed command or file with one; a build is not a fix */
  const J = job && typeof job === "object" ? job : job ? { cmd: job, label: job } : null;
  const why = !res.ok ? res.msg : !J ? "its answer had no command or file" : (J.hold != null ? J.hold : meHold(J.cmd)) ? "its fix needs your tap (" + (J.why || "it cannot be undone") + ")" : "";
  if (why) { live = null; busy = false; meLog("teacher " + seat.name + ": " + why, "teacher"); paint(); return { ok: false, why: why }; }
  live = { id: "", text: "", status: "Teacher · " + seat.name + " · running its fix…", seat: seat.name }; paint();
  const r = await jobRun(J.cmd), label2 = J.label || J.cmd;
  if (!r.done && /Meridian Core is needed|Meridian Core did not take/.test(String(r.out || ""))) {
    live = null; busy = false;
    meLog(label2, "teacher " + seat.name + ": " + String(r.out).slice(0, 180));
    paint();
    return { ok: false, why: String(r.out).trim() };
  }
  meLog(label2, "teacher " + seat.name + " · exit " + r.code);
  const passed = jobPassed(r.code, r.out);
  live = null; busy = false;
  if (!passed) { paint(); return { ok: false, why: "its fix failed too (`" + String(label2).slice(0, 120) + "`, exit " + r.code + ")" }; }
  trainLog({ t: Date.now(), role: row.role, model: seat.name, teacher: seat.name, prompt: row.prompt, reply: String(res.text).slice(0, 6000), outcome: "pass", ev: "termux exit " + r.code + " · " + String(label2).slice(0, 150) });
  if (window.MeridianAdapters) MeridianAdapters.outcome(row.role, true, "teacher");
  const c = curChat();
  if (c) { c.messages.push({ role: "assistant", content: "_Teacher (" + seat.name + ") fixed it._\n\n" + res.text, ts: Date.now(), seat: seat.name, teacher: true }); c.updated = Date.now(); saveChats(chats); }
  paint();
  if (++meChain > 6) { toast("Me mode: 6 commands in a row, tap Run to go on"); return { ok: true }; }
  draft = "Output of `" + label2 + "` (exit " + r.code + "):\n```\n" + r.out + "\n```\nContinue with this output.";
  meFromRun = true; xShown = "Teacher ran: " + label2 + " (exit " + r.code + ")";
  chatCall("send");
  return { ok: true };
}
function teacherBackground(role, prompt, reply) {
  const seat = X.teacherBg ? teacherSeat() : null;
  if (!seat || teacherBgBusy || !String(prompt || "").trim() || !String(reply || "").trim()) return;
  teacherBgBusy = true;
  const sys = chatCall("brief", seat, false) + "\n\nYou check answers from a small local model on this phone and teach it. Reply in exactly this form:\n"
    + "VERDICT: BETTER (your answer would be clearly better: more correct, more complete or more useful) or VERDICT: SAME\n---\n"
    + "your own complete answer to the request, written as this assistant answers (it becomes a training example: never mention the local answer or this check).";
  teacherAsk(seat, sys, "Request:\n" + String(prompt).slice(0, 4000) + "\n\nThe local model's answer:\n" + String(reply).slice(0, 4000)).then(function (res) {
    teacherBgBusy = false;
    if (!res.ok) return;
    const m = res.text.match(/VERDICT:\s*(BETTER|SAME)\b[\s\S]*?\n-{3,}\s*\n([\s\S]+)$/i);
    if (!m || m[1].toUpperCase() !== "BETTER" || !m[2].trim()) return;
    trainLog({ t: Date.now(), role: role, model: seat.name, teacher: seat.name, prompt: String(prompt).slice(0, 4000), reply: m[2].trim().slice(0, 6000), outcome: "teacher" });
    if (window.MeridianAdapters) MeridianAdapters.note(role, "teacher", "background");
  });
}
async function teacherItems(slot) {
  const seat = teacherSeat(), br = TEACHER_BRANCHES[slot];
  if (!seat) { toast("The teacher needs an online seat with a key (Settings)"); return; }
  if (!br) { toast(slot + " learns from runs, not from Q&A items"); return; }
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, ""), files = [], asked = [];
  for (let part = 1; part <= 5; part++) {
    toast("Teacher · " + seat.name + " · " + slot + " · items " + ((part - 1) * 10 + 1) + "-" + part * 10 + "…");
    const res = await teacherAsk(seat, TEACHER_ITEM_RULES, "Write 10 items for these branches: " + br + ". Id prefix: teacher-" + slot + "-" + day + "-" + part + "." + (/^code-/.test(slot) ? " Every question names its programming language (the library sorts code items by it)." : "") + (asked.length ? " Already written, do not repeat: " + asked.join(" | ").slice(0, 1500) : ""), 12);
    if (!res.ok) { toast("Teacher stopped: " + String(res.msg).slice(0, 120)); break; }
    const name = "teacher_" + slot + "_" + day + "_part" + String(part).padStart(2, "0") + ".txt";
    let b64 = ""; try { b64 = btoa(unescape(encodeURIComponent(res.text))); } catch (e) { break; }
    const w = await termuxRun('D="$HOME/storage/downloads/meridian-qa"; [ -d "$HOME/storage/downloads" ] || D="$HOME/meridian-qa"; mkdir -p "$D" && printf %s \'' + b64 + '\' | base64 -d > "$D/' + name + '" && echo "SAVED $D/' + name + '"', 60);
    if (!/SAVED /.test(String(w.out || ""))) { toast("Could not save " + name); break; }
    files.push(name); res.text.split("\n").forEach(function (l) { const q = (l.match(/"question":\s*"([^"]{0,80})/) || [])[1]; if (q) asked.push(q); });
  }
  const n = files.length;
  if (n) toast(n + " part(s) saved to Download/meridian-qa.");   /* E: the old Q&A review tool (tools/qa_review.py) stayed in Clean-Meridian */
}
/* agent/actions asks the teacher about a failed build through the kit's slot */
chatSlot("rescue", teacherRescue);
