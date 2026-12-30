/* engine/answer: a message for a model on this phone, from start to end. The Chat's turn asks three things (kernel/page ASKS) and
   knows nothing of files, ports, adapters or sampling:
     models.ready   which model takes the message, started and answering
     models.answer  the request in that model's own form (fitted to its context, its adapter, sampling, thinking and tools), sent
                    through Core, with Seat 2 behind it
     models.better  what to do when it failed or was not sure: the same model once more with the cause removed, or a stronger one
   A model comes back as plain facts (facts()); the asker hands them back as they were. Nothing is kept here between asks. */

/* ---------- 2.5.0: a local answer runs in Meridian Core's work service ----------
   The same OpenAI-style request to llama-server, sent by Core (MeridianWork http), so closing Chat never kills it. The answer
   comes back through Core's shared data (work.chat), at once by change notice. Chat keeps a list of answers it is waiting for;
   one that finishes while Chat is closed is added to its chat when Chat is opened again. */
const coreWaits = {};
const CORE_PENDING = "m-core-pending";
/* 3.0.00 which local models get Meridian's tools as real tool calls: those that picked the right tool with exact arguments in
   at least 80% of the Model Lab's tool test with 10 tools (Meridian's list has 3). Unmeasured or weaker models keep writing the
   blocks (```termux, ```file, ```build), which run the same way. */
const TOOLS_MIN = 80;
/* a turn with tools: this many times back to the model at most, and this many calls of one answer */
const TOOL_ROUNDS = 6, TOOL_CALLS = 4;
const TPL_RX = /roles must alternate|system role|system message|raise_exception|conversation roles|chat template|jinja/i;
/* 3.0.00 a maths or logic problem in words (numbers and a question of quantity, or "solve", "prove") thinks too: model cards
   recommend thinking mode for reasoning tasks, and a word problem is where a small model guesses without it */
const THINK_MATH_RX = /\b(solve|prove|equation|probability|how many|how much|how long|how far|average|ratio|percent(age)?|riješi|dokaži|jednadžb|vjerojatnost|koliko|prosjek|omjer|postot)/i;
/* Seat 2 is Seat 1's backup (the chain in engine/router/conf/jobs.json), and Core decides which one answers
   (engine/router, DUPLICATES.md C1): Chat asks Core where the turn goes (models.choose), builds the request for that
   port's model (its adapters, sampling and thinking) and sends it there. When the answer fails, Chat asks again: a Seat 1
   that does not take the connection is down for Core's probe and cooled by its breaker, so Core answers Seat 2, and the
   same turn goes once to Seat 2's model, and Chat says so. A turn the owner stopped is not retried. */
/* Meridian model servers are resolved through the shared Chat/ports contract (MAIN_PORT and ROLES).
   The primary seat, helper and judge are optional. Chat consumes those published values rather than owning a second
   port map; Core/ModelGate remains the shared job-routing authority.
   Other apps never name Chat's local ports: they submit a job and Core's ModelGate picks the server.
   The local pipeline routing: line 1 (primary seat) answers, line 2 (helper seat) handles its existing auxiliary turn.
   Hard-turn text: code, long or step-by-step messages and files (engine.weigh 3
   or more). Line 2 is started once and stays up beside line 1, so a hard turn never swaps the primary model in and out (a
   reload costs seconds to minutes). No line 2 picked, or line 2 not bigger than line 1: everything stays on line 1, as before.
   No line 3 in Chat. */
function registeredChatPort(port) {
  port = Number(port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return false;
  try {
    const m = window.MeridianBus && MeridianBus.models();
    const seat = m && m.servers && m.servers[String(port)];
    return !!seat && seat.owner === "chat";
  } catch (e) { return false; }
}
function corePending(list) { if (list) { try { localStorage.setItem(CORE_PENDING, JSON.stringify(list)); } catch (e) {} return list; } try { return JSON.parse(localStorage.getItem(CORE_PENDING) || "[]"); } catch (e) { return []; } }
function coreResult(rec) {
  if (!rec) return { ok: false, message: "No answer from Meridian Core." };
  if (rec.state === "cancelled") return { ok: false, stopped: true, message: userStop ? "Stopped by you." : "Stopped." };
  if (rec.state !== "done") return { ok: false, message: rec.text && rec.code >= 400 ? "HTTP " + rec.code + ": " + String(rec.text).slice(0, 600) : (rec.err || "The model did not answer.") };
  try {
    const j = JSON.parse(rec.text || "{}");
    if (!window.MeridianOpenAIContract || !MeridianOpenAIContract.available) return { ok: false, message: "The response contract validator is unavailable; malformed model output was not accepted." };
    const contract = MeridianOpenAIContract.validate(j);
    if (!contract.ok) return { ok: false, message: "The local model returned a malformed completion envelope. No tool actions were accepted." };
    const u = j.usage || {}, msg = ((j.choices || [])[0] || {}).message || {};
    /* a tool call: an action (a command, a file, a build) becomes the block it stands for, so it runs the one way those run
       (holds, sandbox check, Core). A call that an engine answers, or one that is wrong, goes back to the model with its
       answer (goRound); it is handed on here as calls */
    let content = String(msg.content || "");
    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
      const T = window.MeridianTools, u0 = { tokens: Number(u.total_tokens) || 0, promptTokens: Number(u.prompt_tokens) || 0 };
      if (T && msg.tool_calls.every(function (t) { return T.kind(t) === "action"; })) content = (content.trim() ? content.trim() + "\n\n" : "") + T.toBlocks(msg.tool_calls);
      else if (T) return Object.assign({ ok: true, content: content, calls: msg.tool_calls.slice(0, TOOL_CALLS), viaCore: true, ms: rec.ms, tps: Number((j.timings || {}).predicted_per_second) || 0 }, u0);
    }
    /* 3.0.00: only thinking came back (the reply ran out inside the thinking) */
    if (!content.trim() && String(msg.reasoning_content || "").trim()) return { ok: false, thinkingOnly: true, message: "The model spent its reply tokens thinking and wrote no answer." };
    /* M3 llama-server's own writing speed (timings.predicted_per_second), shown under the answer; never estimated */
    const tm = j.timings || {}, tps = Number(tm.predicted_per_second) || 0;
    const timing = tps > 0 ? { wrote: Number(tm.predicted_n) || 0, tps: tps, read: Number(tm.prompt_n) || 0, pps: Number(tm.prompt_per_second) || 0, firstMs: Number(tm.prompt_ms) || 0 } : null;
    return { ok: true, content: content, tokens: Number(u.total_tokens) || 0, promptTokens: Number(u.prompt_tokens) || 0, viaCore: true, ms: rec.ms, tps: tps, timing: timing };
  } catch (e) { return { ok: false, message: "Meridian Core returned something that is not an answer." }; }
}
/* MeridianJobs collapses Core's record; coreResult still wants state, text, code and err, so a finished job is rebuilt.
   A turn that is still waiting after the shared helper's limit is stopped: Core would otherwise keep the only slot. */
function jobRecord(r) {
  if (!r) return null;
  if (r.err === "Stopped.") return { state: "cancelled", text: "", code: 0, err: "", ms: r.ms || 0 };
  if (r.ok) return { state: "done", text: r.text || "", code: r.code || 200, err: "", ms: r.ms || 0 };
  return { state: "error", text: r.text || "", code: r.code || 0, err: r.err || "", ms: r.ms || 0 };
}
/* the tools for a model that was measured as good with them: Model Lab's tool test, else the short check below */
function toolsFor(lm) {
  if (!lm || !window.MeridianTools) return null;
  const t = window.ModelLab && typeof ModelLab.toolScore === "function" ? ModelLab.toolScore(lm.name) : null;
  if (!(t ? t.s10 >= TOOLS_MIN : lm.toolCheck ? lm.toolCheck.ok : trained(lm))) return null;
  /* a large mixture reads about 20 tokens a second: the whole list would be a minute before its first word */
  return window.MeridianPreset && MeridianPreset.large(lm) ? MeridianTools.list(0, FEW) : MeridianTools.list(realCtx(lm));
}
const FEW = ["look_up", "calculate", "phone_status", "run_code"];
/* made to call tools by its makers (the model cards of Qwen3 and gpt-oss): it has them from the first question on. What this phone
   measured, or a check that failed here, comes before that */
function trained(lm) { return /qwen-?3|gpt-?oss/i.test(String(lm.file || "") + " " + String(lm.name || "")); }
/* A model nobody tested gets a short check of its own, once, after its first answer: three questions that each need one tool
   with exact arguments, with the whole list before it. All three right, and it has the tools from the next message on. */
const TOOL_CHECK = [
  ["Work this out exactly: 3817 * 46", function (n, a) { return n === "calculate" && MeridianTools.calculate(a.expression).text === "175582"; }],
  ["How warm is my phone right now?", function (n, a) { return n === "phone_status" && /^(temperature|all)$/.test(a.what); }],
  ["Check in the library what a LoRA adapter is.", function (n, a) { return n === "look_up" && /lora/i.test(a.question); }]
];
let toolChecking = false, toolJob = "";
/* passed: for good. Failed: asked again after a day, for a model that was cut off or disturbed once had no tools for ever */
function toolsKnown(lm) { return !lm.toolCheck && (trained(lm) || !!window.MeridianPreset && MeridianPreset.large(lm)) || !!lm.toolCheck && (lm.toolCheck.ok || Date.now() - lm.toolCheck.at < 86400000); }
async function checkTools(lm) {
  if (toolChecking || busy || !lm || toolsKnown(lm) || X.mesh.loaded !== lm.id || !window.MeridianTools || !window.MeridianJobs || !MeridianJobs.available() || (window.ModelLab && ModelLab.toolScore && ModelLab.toolScore(lm.name))) return;
  toolChecking = true; let right = 0, heard = 0;
  try {
    for (const q of TOOL_CHECK) {
      if (busy) return;   /* the owner writes: his message goes first, the check comes another time */
      const r = await MeridianJobs.http({ url: "http://127.0.0.1:" + MAIN_PORT + "/v1/chat/completions", body: { model: lm.name || "local", messages: [{ role: "user", content: q[0] }], tools: MeridianTools.list(realCtx(lm)), tool_choice: "auto", stream: false, cache_prompt: true, temperature: 0, max_tokens: 500, reasoning_effort: "none", chat_template_kwargs: { enable_thinking: false } } }, { timeoutMs: 120000, prefix: "toolcheck", onStart: function (id) { toolJob = id; if (busy) coreCancel(id); } });
      if (!r || !r.ok) return;
      const j = JSON.parse(r.text || "{}"), c = ((((j.choices || [])[0] || {}).message || {}).tool_calls || [])[0]; heard++;
      let ok = false; try { const f = c && c.function; ok = !!f && MeridianTools.validate(c).ok && q[1](f.name, typeof f.arguments === "string" ? JSON.parse(f.arguments) : f.arguments); } catch (e) { ok = false; }
      if (ok) right++;
    }
    lm.toolCheck = { ok: right === TOOL_CHECK.length, right: right, of: heard, at: Date.now() }; saveX();
    if (lm.toolCheck.ok) toast(lm.name + " can use Meridian's tools now.");
  } catch (e) { /* an answer that is no JSON: the check comes another time */ }
  finally { toolChecking = false; toolJob = ""; }
}
function coreAnswer(req, who, cfg, lm) {
  const chatId = req.chat || "", tu = lm ? meshTuneFor(lm) : null, l2 = req.line === 2;
  if (toolJob) { coreCancel(toolJob); toolJob = ""; }   /* the owner's question does not wait behind a check */
  let pre = Promise.resolve(false), restoring = false;
  /* the server was restarted (no chat in its slot) and this chat was saved before: restore it first (line 1 only: the saved
     slots belong to the primary seat; a line 2 turn leaves them alone). A restore that does not finish is not recorded as this chat's slot,
     so the next message tries again. The question is still asked. */
  if (!l2 && lm && tu && slotsOn(tu) && !X.slotChat && X.slotSaved && X.slotSaved[slotFile(lm, chatId)]) { restoring = true; pre = slotCall(lm, "restore", chatId); }
  return pre.then(function (restored) { if (lm && !l2 && !(restoring && !restored)) { X.slotChat = chatId; saveX(); } return coreAnswerNow(req, who, cfg, lm); }).then(function (res) {
    /* 3.0.00: a reply that is all thinking and no answer is asked once more with thinking off */
    if (!(res && res.thinkingOnly)) return res;
    return coreAnswerNow(Object.assign({}, req, { noThink: true }), who, cfg, lm).then(function (r2) {
      return r2 && r2.thinkingOnly ? { ok: false, message: "The model spent all its reply tokens thinking and wrote no answer. Raise Max reply in Tweaks, or turn Thinking off for this model." } : r2;
    });
  });
}
function turnThinks(lm, q, r) {
  if (!lm) return false;
  const t = String(q || "");
  if (!meshTuneFor(lm).think) return false;
  if (r && (r.intent === "code" || r.intent === "diagnose") && Number(r.conf) >= 0.6) return true;
  return THINK_MATH_RX.test(t) && /\d/.test(t);
}
/* 3.0.00 the sampling the model's makers recommend, per request (Chat sent none, so llama-server's generic defaults ran:
   temperature 0.8, top-k 40, min-p 0.05, no presence penalty). The values per family are in model-cards.js. Every value
   the owner typed in Tweaks (Sampling) wins: a request value would override the server flag, so that key is left out. */
function samplingFor(lm, think) {
  const want = lm && window.MeridianModelCards ? MeridianModelCards.sampling(String(lm.file || lm.name || ""), think) : {};
  if (!Object.keys(want).length) return {};
  const tu = meshTuneFor(lm), a = tu.adv || {}, out = {};
  const own = { temperature: "temp", top_p: "topp", top_k: "topk", min_p: "minp" };
  Object.keys(want).forEach(function (k) { const v = a[own[k]]; if (v === undefined || v === null || String(v).trim() === "") out[k] = want[k]; });
  return out;
}
/* where Core sends Chat's turn now (models.choose): { port, evidence }; port 0 when Core has no answer. A model the owner
   locked in Chat's model picker is his choice: it goes along as the pick, and no record moves it */
function chatRoute(req) {
  const m = JSON.stringify(req.messages || []), image = /"image_url"/.test(m);
  return MeridianEngines.ask("models", "choose", { job: "chat", pick: X.mesh && X.mesh.lock && X.mesh.lock === X.mesh.loaded ? MAIN_PORT : 0, image: image, chars: image ? 0 : m.length }, { from: "chat" })
    .then(function (r) { return r.output || { port: 0, evidence: "" }; });
}
function coreAnswerNow(req, who, cfg, lm) {
  if (!registeredChatPort(MAIN_PORT)) return Promise.resolve({ ok: false, message: "Chat's main model seat is missing from the shared port registry." });
  const base = String(req.baseUrl || "http://127.0.0.1:" + MAIN_PORT + "/v1");
  /* a turn for another seat (line 2, a role) or one already moved: sent as it is */
  if (req.noBackup || !new RegExp("^http://(127\\.0\\.0\\.1|localhost):" + MAIN_PORT + "\\b").test(base)) return coreAnswerOnce(req, who, cfg, lm);
  /* the same turn on another seat Core chose: that seat's model, with its own settings */
  const onSeat = function (to, failed) {
    const port = to.port;
    const h = port === ROLES.helper.port ? roleModel("helper") : null;
    if (!h) return failed || { ok: false, message: "Meridian Core sends this turn to " + port + ", and Chat has no model there." };
    toast(!failed && to.evidence ? "Seat 2 answers. " + to.evidence : "Seat 1 is not answering; Seat 2 (" + h.name + ") answers.");
    return coreAnswerOnce(Object.assign({}, req, { baseUrl: "http://127.0.0.1:" + port + "/v1", model: h.name, noBackup: true }), who, cfg, h).then(function (r2) {
      if (r2.ok) { r2.backup = h.name; r2.chosen = to.evidence; } return r2;
    });
  };
  return chatRoute(req).then(function (to) {
    if (to.port && to.port !== MAIN_PORT) return onSeat(to, null);
    return coreAnswerOnce(req, who, cfg, lm).then(function (res) {
      if (res.ok) res.chosen = to.evidence;
      if (res.ok || res.stopped) return res;
      return chatRoute(req).then(function (t2) { return t2.port && t2.port !== MAIN_PORT ? onSeat(t2, res) : res; });
    });
  });
}
/* a turn's request, as llama-server gets it */
/* the word that means "answer at once": "none" switches thinking off for the Qwen and MiniCPM models. gpt-oss has no such level: its
   makers define low, medium and high (model card, arXiv 2508.10925), "none" would stand in its prompt as a word it never learned */
function briefly(m) { return /gpt-?oss/i.test(String(m && (m.file || m.path) || "") + " " + String(m && m.name || "")) ? "low" : "none"; }
function bodyFor(req, lm) {
  const n = lm ? Number(meshTuneFor(lm).n) || 0 : 0;
  const body = { model: req.model || "local", messages: req.messages, stream: false, cache_prompt: true };
  const lora = loraFor(lm, req.slot); if (lora) body.lora = lora;
  if (lm && lm.loraIds && req.slot !== "plain" && window.MeridianAdapters) MeridianAdapters.note(req.slot || "chat", lora && lora.some(function (x) { return x.scale === 1; }) ? "used" : "missing", "chat");
  /* 3.0.00: thinking per request, the way llama-server documents it (tools/server/README.md, MIT:
     chat_template_kwargs {"enable_thinking": false}, reasoning_effort "none" disables reasoning, server-common.cpp checks the
     template's levels first so "none" never 400s) and Ollama's per-request "think" switch (docs/api.md, MIT).
     Plain chat never thinks (it spent its whole reply on thinking and answered nothing);
     the model thinks only when its Thinking switch is on and the router is fairly sure (0.6) this is code or a diagnosis.
     A reply always has a cap: the owner's Max reply, else 1024 tokens (2048 when thinking). */
  const lastQ = (function () { for (let i = (req.messages || []).length - 1; i >= 0; i--) { const mm = req.messages[i]; if (mm.role === "user") return String(typeof mm.content === "string" ? mm.content : (mm.content && mm.content[0] && mm.content[0].text) || "").split("\n\n")[0].slice(0, 600); } return ""; })();
  const think = !req.noThink && turnThinks(lm, lastQ, req.route);
  body.chat_template_kwargs = { enable_thinking: think };
  if (!think) body.reasoning_effort = briefly(lm);
  body.max_tokens = n > 0 ? n : (think ? 2048 : 1024);
  Object.assign(body, samplingFor(lm, think));
  /* 3.0.00 Meridian's tools (meridian-tools.js) for a local model this phone measured as good with tools (Model Lab) */
  const tl = toolsFor(lm); if (tl) { body.tools = tl; body.tool_choice = req.lastRound ? "none" : "auto"; }
  return body;
}
/* The rules, the tools and what was said before are the same for the next question, and a phone reads them at about 125 tokens
   a second. They are read while the owner still types: the same request with one token of answer, which nobody sees.
   llama-server keeps what it read, so after Send only the question itself is new. */
function readAhead(req, lm) {
  if (!window.MeridianJobs || !MeridianJobs.available()) return Promise.resolve({ verdict: "not-here", ok: false });
  return MeridianJobs.http({ url: req.baseUrl + "/chat/completions", body: Object.assign(bodyFor(req, lm), { max_tokens: 1 }) }, { prefix: "ahead", timeoutMs: 60000, steps: false })
    .then(function (r) { return { verdict: r.ok ? "read" : "failed", ok: !!r.ok, ms: r.ms, message: r.err }; });
}
/* What one answer cost the phone. The port's holder writes its server's numbers once a second while it works (engine/start-port
   start.sh); read before and after, the difference is this answer's own. Without them only llama.cpp's own timings are told. */
function portNumbers(base) {
  return MeridianJobs.http({ url: base.replace(/\/v1$/, "") + "/numbers.json" }, { prefix: "num", timeoutMs: 4000, steps: false }).then(function (r) { try { return r && r.ok ? JSON.parse(r.text) : null; } catch (e) { return null; } }, function () { return null; });
}
function answerCost(timing, a, b, warm) {
  if (!timing) return null;
  const n = { wrote: timing.wrote, tps: Math.round(timing.tps * 10) / 10, read: timing.read, pps: Math.round(timing.pps * 10) / 10, firstMs: Math.round(timing.firstMs) }, all = timing.wrote + timing.read;
  if (b && b.held > 0) { n.ownMb = Math.round(b.own / 1024); n.heldMb = Math.round(b.held / 1024); }
  if (a && b && b.work > a.work) {   /* a server that started again in between begins at 1: then nothing is subtracted */
    if (b.read != null && a.read != null && b.read >= a.read && all) n.mbToken = Math.round((b.read - a.read) / 1048576 / all * 10) / 10;
    if (b.mhz > a.mhz) { n.mhz = Math.round((b.mhz - a.mhz) / (b.work - a.work)); n.allowed = Math.round((b.allowed - a.allowed) / (b.work - a.work)); n.most = b.most; }
  }
  if (warm > 0) n.battery = warm;
  return n;
}
function batteryNow() {
  return MeridianEngines.ask("phone", "read", { what: "temperature" }, { from: "chat", seconds: 6 }).then(function (r) { const m = /battery[^\d\n]*(\d+(?:\.\d+)?)/i.exec(String(((r && r.output) || {}).text || "")); return m ? Number(m[1]) : 0; }, function () { return 0; });
}
function coreAnswerOnce(req, who, cfg, lm) {
  const local = /^http:\/\/(127\.0\.0\.1|localhost):(\d+)/.exec(req.baseUrl || "");
  if (local ? !registeredChatPort(Number(local[2])) : !registeredChatPort(MAIN_PORT)) return Promise.resolve({ ok: false, message: "The requested local model port is missing from the shared port registry." });
  const base = local ? String(req.baseUrl).replace(/\/+$/, "") : "http://127.0.0.1:" + MAIN_PORT + "/v1";
  const body = bodyFor(req, lm);
  if (!window.MeridianJobs || !MeridianJobs.available()) return Promise.resolve({ ok: false, message: "Meridian Core did not take the request." });
  let id = "", settled = false; const reading = (who ? who.name : seatName(cfg.activeSeat)) + " is reading your question…";   /* what the wait is: Core passes it on at once */
  const before = portNumbers(base);
  return new Promise(function (resolve) {
    function settle(res) {
      if (!settled && res && res.ok && res.timing) res.cost = Promise.all([before, new Promise(function (go) { setTimeout(go, 1300); }).then(function () { return Promise.all([portNumbers(base), batteryNow()]); })]).then(function (x) { return answerCost(res.timing, x[0], x[1][0], x[1][1]); });   /* the answer does not wait for it */
      if (settled) return;
      settled = true;
      if (id) { delete coreWaits[id]; corePending(corePending().filter(function (p) { return p.id !== id; })); }
      resolve(res);
    }
    /* coreWaits stays, so Stop still cancels this id and a job that finished while Chat was closed is not added twice.
       MeridianJobs is the only wait on it. */
    MeridianJobs.http({ url: base + "/chat/completions", body: body, fold: true }, {
      prefix: "a", timeoutMs: 900000,
      /* the words as the model writes them */
      onProgress: function (rec) {
        if (settled || !live || live.id !== id) return;
        const hot = MeridianJobs.hot(rec);
        if (hot || live.hot) {   /* Heat Guard holds the request: the owner reads why, and that it goes on by itself */
          const words = hot || reading; live.hot = !!hot;
          if (live.status !== words) { live.status = words; paint(); }
          if (hot) return;
        }
        const t = MeridianText.split(rec.text || "").answer;
        if (!t.trim() || t === live.text) return;
        if (!live.text) live.status = "Writing…";
        live.text = t; chatFire("words");
      },
      onStart: function (newId) {
        id = newId;
        corePending(corePending().concat([{ id: id, chat: req.chat || "", model: (lm && lm.name) || req.model || "Local model", ts: Date.now() }]).slice(-20));
        coreWaits[id] = settle;
        live = { id: id, text: "", status: reading, seat: who ? who.name : seatName(cfg.activeSeat) };
        paint();
        if (userStop || req.signal && req.signal.aborted) coreCancel(id);   /* Stop may have been tapped before Core returned the job id. */
      }
    }).then(function (r) {
      if (settled) return;
      if (!id) { settle({ ok: false, message: (r && r.err) || "Meridian Core did not take the request." }); return; }
      settle(coreResult(jobRecord(r)));
    }).catch(function () {
      /* A rejected wait must settle the outer Promise too; otherwise sendMessage stays busy forever. */
      if (settled) return;
      if (id) { try { MeridianWork.cancel(id); } catch (e) {} }
      settle({ ok: false, message: "Meridian Core request failed or timed out." });
    });
  });
}
/* a turn that was asking for tools when Chat was closed cannot go on by itself: it says so */
function unasked(res) { return res.ok && res.calls ? Object.assign({}, res, { calls: null, content: (res.content ? res.content + "\n\n" : "") + "_The model wanted to look something up when Chat was closed. Send the message again and it goes on._" }) : res; }
/* answers that finished (or still run) in Core while Chat was closed */
function coreSweep() {
  if (!window.MeridianData || document.hidden) return;
  corePending().forEach(function (p) {
    if (coreWaits[p.id]) return;
    const rec = coreRecord(p.id);
    /* still answering in Core: MeridianJobs waits on it (the one wait on a Core job) */
    if (rec && rec.state === "running") {
      coreWaits[p.id] = function (res) { chatCall("late", p, res); };
      if (window.MeridianJobs) MeridianJobs.wait(p.id).then(function (r) {
        const w = coreWaits[p.id]; if (!w) return;
        delete coreWaits[p.id]; corePending(corePending().filter(function (x) { return x.id !== p.id; }));
        w(unasked(coreResult(jobRecord(r))));
      });
      return;
    }
    corePending(corePending().filter(function (x) { return x.id !== p.id; }));
    if (rec) chatCall("late", p, unasked(coreResult(rec)));
  });
}
/* which adapter this turn wants: a file written in the sandbox → its language's code adapter; other command output →
   fixer-shell when it failed, worker-shell when it ran; a message → its subject (code language, android, llm, net) or chat */
function turnRole(text) {
  const t = String(text || ""), S = MeridianSlots;
  const w = t.match(/^Output of `write (\S+)/);
  if (w && S.code(w[1])) return S.code(w[1]);
  const bl = t.match(/^Result of building `([a-z+]+)`/);
  if (bl && S.code(bl[1])) return S.code(bl[1]);
  if (/^Output of `/.test(t)) return /CHECK FAILED|\(exit [1-9]\d*\)/.test(t) ? "fixer-shell" : "worker-shell";
  /* a table, a list or JSON: with the chat adapter and Chat's rules together the answer came in prose (S26, 29 December). The adapter
     alone gave a table there, the rules alone do too, so the model answers by itself, a sixth faster as well */
  return S.topic(t) || (S.shape && S.shape(t) ? "plain" : "chat");
}
function noteOverhead(m, obs) {
  obs = Math.max(0, Math.min(4000, Math.round(obs)));
  m.overhead = m.overhead == null ? obs : Math.round(m.overhead * 0.5 + obs * 0.5); saveX();
}
/* the native agent reports prompt + reply tokens of the turn; the reply's share is counted from its text */
function learnOverhead(m, replyText, res, f) {
  if (!m || !res || !f || f.model !== m.id || !(Number(res.tokens) > 0)) return;
  /* 2.5.0: an answer through Core carries llama-server's own usage.prompt_tokens (exact); the native agent gives only a total */
  const exact = Number(res.promptTokens) > 0;
  const prompt = exact ? Number(res.promptTokens) : Number(res.tokens) - estTok(String(replyText || "").length);
  if (prompt <= 0 || prompt > 2 * (f.est + (m.overhead == null ? 600 : m.overhead)) + 200) return;   /* several tool rounds: not one prompt */
  m.lastPrompt = { tokens: Math.round(prompt), est: f.est, at: Date.now(), exact: exact };
  noteOverhead(m, prompt - f.est);
}
function ctxErr(er) {
  if (!/exceed_context_size|exceeds the available context|context size/i.test(er)) return null;
  const n = er.match(/"n_ctx"\s*:\s*(\d+)/) || er.match(/context size \((\d+) tokens\)/i);
  const p = er.match(/"n_prompt_tokens"\s*:\s*(\d+)/) || er.match(/request \((\d+) tokens\)/i);
  return { nctx: n ? Number(n[1]) : 0, prompt: p ? Number(p[1]) : 0 };
}
function errShort(er) {
  const m = String(er).match(/"message"\s*:\s*"([^"]{1,200})"/);
  return (m ? m[1] : String(er).replace(/^[^:\n]{1,40}:\s*/, "").replace(/\{[\s\S]*\}/, "").trim() || "no answer").slice(0, 120);
}
function coreCancel(id) { try { MeridianWork.cancel(id); } catch (e) {} }

/* ---------- the model of a turn ---------- */
const UNREACHED_RX = /Failed to connect|ECONNREFUSED|Connection refused/i;
const LAST_RETRY = 4, LAST_HOP = 3;
function modelBy(id) { return meshModels().find(function (m) { return m.id === id; }) || null; }
/* why: how it was picked (shown under the answer). canStep: a stronger one may still take over, so the model may say ESCALATE */
function facts(m, why, need, old) {
  const auto = meshTune().auto && !X.mesh.lock && !!meshNext(m), path = (old ? old.path : []).concat([m.name]);
  return Object.assign({ line: 1, line1: "", tries: 0, hops: 0, again: false, grown: false }, old || {},
    { id: m.id, name: m.name, billions: Number(paramsOf(m)) || 0, small: smallModel(m), need: need, level: need || meshLevel(m), why: old ? old.why.split(" · ")[0] + " · " + path.join(" → ") : why, path: path, canStep: auto, slow: !!(window.MeridianPreset && MeridianPreset.large(m)), calc: (toolsFor(m) || []).some(function (t) { return t.function.name === "calculate"; }) });
}
function saying(status, name) { live = { id: "", text: "", status: status, seat: name }; paint(); }
/* the largest model below this one whose file is on the phone: for one that does not fit into the free memory */
function meshSmaller(cur, tried) {
  const size = function (m) { return Number(m.bytes) || (Number(paramsOf(m)) || 0) * 6e8; };
  return meshUsable().filter(function (m) { return m.id !== cur.id && tried.indexOf(m.id) < 0 && size(m) < size(cur); }).sort(function (a, b) { return size(b) - size(a); })[0] || null;
}
/* the next stronger model whose file is on the phone, loaded: { m, ok, msg }, or null when there is none */
async function loadStronger(cur, path) {
  let nx = meshNext(cur), lr = null;
  while (nx) {
    saying(path.concat([nx.name]).join(" → ") + " · loading…", nx.name);
    lr = await meshLoad(nx);
    if (lr.ok || !lr.missing || userStop) return { m: nx, ok: !!lr.ok, msg: String(lr.msg || "").split("\n")[0] };
    const n2 = meshNext(nx); if (!n2) return { m: nx, ok: false, msg: String(lr.msg || "").split("\n")[0] };
    nx = n2;
  }
  return null;
}
/* line 2, on its own server beside line 1 */
async function line2Up(l2, status) {
  if (pipeState().up.helper === l2.id) return { ok: true };
  saying(status, l2.name);
  const rs = await roleStart("helper");
  return { ok: !!(rs && rs.ok) && pipeState().up.helper === l2.id, msg: String((rs && rs.msg) || "") };
}
/* the picked port's own server: the helper's and the judge's ports are seats, every other port starts through its window */
async function ownUp(own, quiet) {
  const W = MeridianPage.need("chat.portwin"), on = function () { return own.role ? pipeState().up[own.role] === own.m.id : ((X.portUp || {})[own.port] === own.m.id); };
  if (on()) return { ok: true };
  if (!quiet) saying("Starting " + own.m.name + " on " + own.port + "…", own.m.name);
  const r = own.role ? await roleStart(own.role) : W && W.start ? await W.start(own.port) : { ok: false, msg: "Port " + own.port + " cannot be started from here." };
  return { ok: !!(r && r.ok) && on(), msg: String((r && r.msg) || "").split("\n")[0] };
}
/* How hard a message is, 1 (talk) to 4 (hard thinking), and how each model did on this phone's judged messages like it. Core works it
   out before any model is asked (Rust, native/learning difficulty: 26 of 30 new questions right, the expression before it 19). A
   model that had to give way on two or more such messages, and more often than not, is not asked again for this one. */
async function weigh(i, text, ctx) {
  const like = text.length > 12 ? await ctx.ask("knowledge", "find", { q: text.slice(0, 1500), library: false, learned: false, judged: 24 }) : null;
  const w = engineAsk("engine.weigh", { text: text.slice(0, 20000), files: !!i.files, images: !!i.images, judged: like && like.output ? like.output.judged : [] }) || { need: i.files || text.length > 300 ? 3 : 2, why: [], past: [] };
  w.weak = w.past.filter(function (p) { return p.seen >= 2 && p.passed * 2 < p.seen; }).map(function (p) { return p.model; });
  return w;
}
MeridianEngines.answer("models", "ready", async function (i, ctx) {
  const PW = window.MeridianPortWin;
  if (PW && PW.known) { if (i.look === "soon") PW.known(); else if (!i.look && !i.keep) await PW.known(); }
  const text = String(i.text || ""), slot = turnRole(text), now = modelBy(X.mesh.loaded);
  /* the owner begins to type: the port he picked is started now, not after Send; without a pick only what runs already is named */
  if (i.look === "soon") {
    const o = typeof askPort === "function" ? askPort() : null, h = roleModel("helper");
    if (o && o.role !== "fixer") return (await ownUp(o, true)).ok ? { verdict: "ready", slot: slot, model: Object.assign(facts(o.m, "your choice · " + o.port, 0), { line: 2, port: o.port, own: true }) } : { verdict: "none", slot: slot, model: null };
    if (h && !o && pipeState().up.helper === h.id) return { verdict: "ready", slot: slot, model: Object.assign(facts(h, "already running", 0), { line: 2, port: ROLES.helper.port }) };
  }
  if (i.look) return { verdict: now ? "ready" : "none", slot: slot, model: now ? facts(now, "same model", 0) : null };
  const w = i.keep ? { need: 2, why: [], weak: [] } : await weigh(i, text, ctx);
  let p = i.keep && now ? { m: now, why: "same model", need: 0 } : meshRoute(w.need, [], w.weak);
  /* the port the owner picked in the corner answers, whatever the router thinks; when it cannot start, that is said and no
     other model takes its place */
  const own = i.keep || typeof askPort !== "function" ? null : askPort();
  if (own && own.role !== "fixer") {
    const up = await ownUp(own);
    if (up.ok) return { verdict: "ready", slot: slot, model: Object.assign(facts(own.m, "your choice · " + own.port, w.need), { line: 2, port: own.port, own: true, line1: "", canStep: false }), used: [own.m.name] };
    return userStop ? { verdict: "none", slot: slot, model: null } : { verdict: "failed", slot: slot, model: facts(own.m, "your choice · " + own.port, w.need), why: up.msg || "It did not start.", failed: [] };
  }
  if (own) p = { m: own.m, why: "your choice", need: w.need };
  if (!p) return { verdict: "none", slot: slot, model: null };
  /* the model that runs already answers instead of a second one being loaded beside it (two of them do not fit into a phone) */
  const run2 = own || i.keep || i.images || X.mesh.loaded === p.m.id || w.need > 3 ? null : roleModel("helper");
  if (run2 && pipeState().up.helper === run2.id && !w.weak.includes(run2.name))
    return { verdict: "ready", slot: slot, model: Object.assign(facts(run2, "already running", w.need), { line: 2, port: ROLES.helper.port, line1: "" }), used: [run2.name] };
  /* a hard message goes to the bigger of the two lines, an easy one to the smaller (line2For) */
  const l2 = i.keep || own ? null : i.images ? null : line2For(p, w.need, !!i.files, w.weak);
  if (l2) {
    const up = await line2Up(l2, "Starting line 2 (" + l2.name + ") for this harder question…"), need = w.need;
    if (up.ok) return { verdict: "ready", slot: slot, model: Object.assign(facts(l2, "line 2 · " + (paramsOf(l2) > paramsOf(p.m) ? (jobName(need) || "harder").toLowerCase() : "quick"), need), { line: 2, line1: p.m.id }), used: [l2.name] };
    if (userStop) return { verdict: "none", slot: slot, model: null };
    toast("Line 2 did not start, line 1 answers: " + up.msg.slice(0, 100));
  }
  /* a model that does not start hands over to the next bigger one; one whose file is gone, to the next choice */
  const tried = [], failed = [];
  for (;;) {
    if (X.mesh.loaded === p.m.id && !p.m.dirty) break;
    saying((tried.length ? tried.map(meshName).join(" → ") + " → " : "") + "Loading " + p.m.name + "…", p.m.name);
    const lr = await meshLoad(p.m);
    if (lr.ok || userStop) break;
    tried.push(p.m.id); if (!lr.missing) failed.push(p.m.name);
    if (own) return { verdict: "failed", slot: slot, model: facts(p.m, p.why, p.need), why: String(lr.msg || "It did not start."), failed: [] };
    const up = lr.missing || lr.nofit ? null : meshNext(p.m, tried), lower = lr.missing || up ? null : meshSmaller(p.m, tried), alt = lr.missing ? meshRoute(w.need, tried, w.weak) : up || lower ? { m: up || lower, why: p.why, need: p.need } : null;
    if (!alt) return { verdict: "failed", slot: slot, model: facts(p.m, p.why, p.need), why: String(lr.msg || "It did not start."), failed: failed.filter(function (x) { return x !== p.m.name; }) };
    p = alt;
  }
  return { verdict: "ready", slot: slot, model: own ? Object.assign(facts(p.m, p.why, p.need), { own: true, canStep: false }) : facts(p.m, p.why, p.need), failed: failed, used: [p.m.name] };
});

/* ---------- models.better ----------
   error: the answer failed and reply is its reason. Otherwise reply is the answer, and "enough" says that it stands.
   -> verdict "same" (ask this model once more), "next" (model: another one, loaded), "enough", or "failed" (why, for the owner) */
MeridianEngines.answer("models", "better", async function (i, ctx) {
  const M = i.model, m = modelBy(M && M.id), reply = String(i.reply || "");
  if (!m) return { verdict: i.error ? "failed" : "enough", why: reply };
  if (i.error) return afterError(M, m, reply);
  const r = await afterAnswer(M, m, reply, i.question);
  /* it had to give way: kept as a failed answer of this model, so the next message like this one starts with a stronger one */
  if (r.verdict === "next" && i.question) ctx.ask("knowledge", "keep", { episode: { slot: turnRole(i.question).replace("plain", "chat"), prompt: String(i.question).slice(0, 4000), reply: reply.slice(0, 2000), model: m.name, reward: 0, evidence: "it did not know, or gave no answer; " + r.model.name + " took over" } });
  return r;
});
async function afterError(M, m, er) {
  function same(more, note) { return { verdict: "same", model: Object.assign({}, M, { tries: M.tries + 1 }, more), note: note || "" }; }
  function failed(why) { return { verdict: "failed", model: M, why: why }; }
  if (UNREACHED_RX.test(er) && !M.again) {
    watchSay(m.name + " stopped answering (Android may have closed it); starting it again", "warn");
    let lr;
    if (M.own && M.line === 2) { const o = askPorts().find(function (x) { return x.port === M.port; }); if (o && o.role) pipeState().up[o.role] = ""; else if (X.portUp) delete X.portUp[M.port]; lr = o && o.m ? await ownUp(o) : { ok: false, msg: "Port " + M.port + " has no model now." }; }
    else if (M.line === 2) { pipeState().up.helper = ""; lr = await line2Up(m, "Starting " + m.name + "…"); } else { saying("Starting " + m.name + "…", m.name); lr = await meshLoad(m); }
    return lr.ok ? same({ again: true }) : failed(String(lr.msg || "It did not start again."));
  }
  if (M.tries >= LAST_RETRY) return failed(m.name + " could not answer: " + errShort(er) + ".");
  /* a chat template that refuses the system message gets the rules in the first user message, from now on */
  if (TPL_RX.test(er) && !m.sysInUser) { m.sysInUser = true; saveX(); return same(); }
  const cx = ctxErr(er);
  if (cx) {
    if (cx.nctx) m.nctx = cx.nctx;
    if (cx.prompt && m.fitEst) { m.lastPrompt = { tokens: cx.prompt, est: m.fitEst, at: Date.now(), exact: true }; noteOverhead(m, cx.prompt - m.fitEst); }
    saveX();
  }
  const have = cx && cx.nctx ? cx.nctx : meshTuneFor(m).ctx;
  if (X.mesh.lock === m.id || M.own) {   /* the owner chose this model: no other one takes over, but its context may grow once */
    const cap = Math.min(131072, (m.meta && m.meta.trainCtx) || 32768), want = cx ? Math.ceil(Math.min(cap, Math.max(have * 2, (cx.prompt || 0) * 1.5)) / 1024) * 1024 : 0;
    if (cx && !M.grown && want > have) {
      m.tune = Object.assign({}, m.tune || {}, { ctx: want }); saveX();
      saying(m.name + " · context " + have + " → " + want + " · reloading…", m.name);
      if ((await meshLoad(m)).ok) return same({ grown: true }, m.name + "'s context was raised to " + want + " tokens");
    }
    return failed(cx ? m.name + "'s context (" + have + " tokens) is too small for this message" + (want > have ? "" : " and cannot grow further") + ". Lower it in Tweaks or start a new chat; Chat stays on the model you chose."
      : m.name + " could not answer: " + errShort(er) + ".");
  }
  const size = cx && cx.nctx ? " (" + cx.nctx + " tokens)" : "", why = cx ? m.name + "'s context was too small" + size : m.name + " could not answer (" + errShort(er) + ")";
  const nx = await loadStronger(m, M.path);
  if (!nx) return failed(cx ? m.name + "'s context" + size + " is too small for this message. Raise Context in Tweaks, or add a bigger model." : m.name + " could not answer: " + errShort(er) + ".");
  if (!nx.ok) return failed(why + ". " + nx.msg);
  return { verdict: "next", model: facts(nx.m, "", M.need, Object.assign({}, M, { line: 1, line1: "", tries: M.tries + 1, again: false })), note: why };
}
async function afterAnswer(M, m, reply, question) {
  const enough = function (note) { return { verdict: "enough", model: M, note: note || "" }; };
  /* the one judge of every app (engine.judge, native/learning answer): it says only that this is no answer, never that one is right */
  const j = engineAsk("engine.judge", { question: question || "", reply: noRules(reply), need: M.need || 0 });
  if (M.own || (j ? !j.weak : noRules(reply))) return enough();   /* the owner picked who answers: nobody else takes over */
  const none = j ? j.why : "gave no answer";
  /* the small line 2 took an easy message and was not sure: line 1 answers, it is loaded already */
  const l1 = M.line === 2 ? modelBy(M.line1) : null;
  if (l1 && paramsOf(m) < paramsOf(l1)) {
    if (X.mesh.loaded !== l1.id) { saying("Loading " + l1.name + "…", l1.name); if (!(await meshLoad(l1)).ok) return enough(l1.name + " did not start"); }
    saying(M.path.concat([l1.name]).join(" → ") + " · answering…", l1.name);
    return { verdict: "next", model: facts(l1, "", M.need, Object.assign({}, M, { line: 1, line1: "", hops: M.hops + 1 })), note: m.name + " " + none + ", so line 1 answered" };
  }
  /* line 1 was not sure: line 2 answers on its own server, no model is swapped. This works with a picked (locked) model too */
  const l2 = M.line === 1 ? roleModel("helper") : null;
  if (l2 && !l2.missing && l2.id !== m.id && paramsOf(l2) > paramsOf(m)) {
    if ((await line2Up(l2, m.name + " " + none + " · starting line 2 (" + l2.name + ")…")).ok) {
      saying(M.path.concat([l2.name]).join(" → ") + " · answering…", l2.name);
      return { verdict: "next", model: facts(l2, "", M.need, Object.assign({}, M, { line: 2, line1: "" })), note: m.name + " " + none + ", so line 2 answered" };
    }
    if (userStop) return enough();
  }
  /* too hard for this model: the next stronger one */
  if (!meshTune().auto || X.mesh.lock || M.hops >= LAST_HOP) return enough();
  const nx = await loadStronger(m, M.path);
  if (!nx) return enough();
  if (!nx.ok) return enough(nx.m.name + " did not start");
  return { verdict: "next", model: facts(nx.m, "", M.need, Object.assign({}, M, { line: 1, line1: "", hops: M.hops + 1 })), note: m.name + " " + none };
}

/* ---------- models.answer ----------
   { messages (the rules first, as "system"), model (as ready or better gave it; none = the loaded one), route, slot, chat, name }
   or { seat: "helper" | "judge", messages, tokens }: a short side job for that seat, only when its model runs already.
   -> { ok, content, tokens, promptTokens, tps, backup, chosen, message, stopped }; "not-here" (messages, base): Core does not take work now,
   so the asker's own way sends them. */
MeridianEngines.answer("models", "answer", async function (i, ctx) {
  if (i.seat) return sideJob(i, ctx);
  const M = i.model, lm = M ? modelBy(M.id) : modelBy(X.mesh.loaded), messages = i.messages.slice(), line = M ? M.line : 1;
  const f = lm ? fitToContext(messages, lm) : null; if (lm) lm.fitEst = f ? f.est : 0;
  /* the fit keeps the rules; for a template that refuses them as a system message they move to the first user message left */
  if (lm && lm.sysInUser && messages[0] && messages[0].role === "system") {
    const sys = messages.shift().content, fu = messages.find(function (m) { return m.role === "user"; });
    if (fu && typeof fu.content === "string") fu.content = sys + "\n\n" + fu.content;
    else if (fu && Array.isArray(fu.content) && fu.content[0] && fu.content[0].type === "text") fu.content[0].text = sys + "\n\n" + fu.content[0].text;
  }
  const base = line === 2 ? "http://127.0.0.1:" + (M.port || ROLES.helper.port) + "/v1" : String(i.base || "http://127.0.0.1:" + MAIN_PORT + "/v1");
  if (!(window.MeridianWork && window.MeridianData && MeridianWork.available() === "1")) return { verdict: "not-here", messages: messages, base: base };
  if (ctx.signal) ctx.signal.addEventListener("abort", function () { Object.keys(coreWaits).forEach(coreCancel); });
  const req = { baseUrl: base, model: i.name || "local", messages: messages, noBackup: i.noBackup === true, line: line, chat: i.chat, route: i.route, slot: i.slot, signal: ctx.signal }, who = { name: i.name || (lm && lm.name) || "Local model" };
  if (i.ahead) return readAhead(req, lm);
  let res = await coreAnswer(req, who, null, lm);
  if (res.ok) learnOverhead(lm, res.content, res, f);
  if (res.ok && res.calls) res = await goRound(res, req, who, lm, ctx);
  if (res.ok && !res.calls) res = await rightSums(res, req, who, lm, ctx);
  if (res.ok && line === 1 && lm && !toolsKnown(lm)) setTimeout(function () { checkTools(lm); }, 4000);
  return Object.assign({ verdict: res.ok ? "answered" : res.stopped ? "stopped" : "failed", used: [res.backup || (lm && lm.name) || ""].filter(Boolean) }, res);
});
/* The helper every model has: the sums in its answer are worked out again. One that is wrong goes back to it once, with the right
   number; when that does not help, the right number stands under the answer. */
async function rightSums(res, req, who, lm, ctx) {
  const c = window.MeridianTools && MeridianTools.sums ? MeridianTools.sums(res.content) : null;
  if (!c || !c.wrong.length || ctx.signal && ctx.signal.aborted) return res;
  const say = c.wrong.slice(0, 6).map(function (w) { return w.sum + " = " + w.is + ", not " + w.said; });
  const sheet = MeridianPage.need("steps.sheet"), run = sheet && sheet.current(), step = run && run.running() ? run.step("tool", "Calculate: " + c.wrong[0].sum, "", { lane: "Tools" }) : "";
  if (live) { live.status = "A sum was wrong: it is written again…"; live.text = ""; paint(); }
  const next = await coreAnswer(Object.assign({}, req, { lastRound: true, messages: req.messages.concat([{ role: "assistant", content: res.content }, { role: "user", content: "Worked out exactly by a calculator: " + say.join("; ") + ". Write the whole answer again with the right numbers, and with every number that follows from them worked out again. Do not mention this correction." }]) }), who, null, lm);
  if (next.stopped) return next;
  const good = next.ok && next.content && !next.calls && MeridianTools.sums(next.content).wrong.length < c.wrong.length;
  if (step) run.done(step, !!good, "phone: " + say[0], { out: say.join("\n") });
  const tools = (res.tools || []).concat([{ name: "calculate", said: say.join("; "), ok: true, from: "phone" }]);
  return good ? Object.assign({}, res, next, { tools: tools }) : Object.assign({}, res, { tools: tools, content: res.content + "\n\n**Meridian's calculator:** " + say.join("; ") + "." });
}
/* The model asked for tools: each one is run, what it said goes back as the tool's message, and the model goes on, until it
   answers. Every call is a line of the turn's run, so the live sheet and its diagram show it while it works. What comes back:
   the answer, tools [{ name, said, ok, from }], web (a page was read from the internet), taint (words from a page or a file
   are in the turn: nothing that acts on the phone may start by itself) and media (a picture that was made). */
async function goRound(res, req, who, lm, ctx) {
  const used = [], sheet = MeridianPage.need("steps.sheet"), run = sheet && sheet.current(), ctxTokens = lm ? realCtx(lm) : 8192;
  let media = null, web = false;
  const S = MeridianTools.session({ room: Math.max(800, Math.min(9000, Math.floor(ctxTokens * 0.6))), ask: function (e, a, input, seconds) { return MeridianEngines.ask(e, a, input, { from: "chat", run: ctx.run, signal: ctx.signal, seconds: Math.min(seconds || 60, Math.max(1, ctx.left())) }); } });
  const messages = req.messages.slice();
  for (let n = 1; res.ok && res.calls; n++) {
    messages.push({ role: "assistant", content: res.content || "", tool_calls: res.calls });
    for (const call of res.calls) {
      const c = call.function || {}, id = call.id || "call-" + used.length;
      const title = MeridianTools.title(call), step = run && run.running() ? run.step("tool", title, "", { lane: "Tools" }) : "";
      if (live) { live.status = title.split(":")[0] + "…"; paint(); }
      const t = await S.run(call);
      if (step) run.done(step, t.ok, (t.from === "web" ? "web: " : "phone: ") + t.said, { out: t.text });
      used.push({ name: c.name || "", said: t.said, ok: t.ok, from: t.from }); paint();
      web = web || t.from === "web"; media = t.media || media;
      messages.push({ role: "tool", tool_call_id: id, content: t.text });
      if (ctx.signal && ctx.signal.aborted) return { ok: false, stopped: true, message: "Stopped by you.", tools: used };
    }
    /* near the end of its context, or of its rounds, the model answers with what it has */
    const full = Number(res.promptTokens) + messages.slice(-res.calls.length).reduce(function (k, m) { return k + estTok(m.content.length); }, 0) > ctxTokens - 1500;
    const next = await coreAnswer(Object.assign({}, req, { messages: messages, lastRound: n >= TOOL_ROUNDS || full }), who, null, lm);
    if (next.ok && next.calls && (n >= TOOL_ROUNDS || full)) { res = { ok: false, message: "The model asked for tools " + used.length + " times and gave no answer." }; break; }
    res = next;
  }
  return Object.assign({}, res, { tools: used, web: web, taint: S.tainted(), media: media });
}
/* the small seats: temperature 0, no thinking, and nothing starts for it */
async function sideJob(i, ctx) {
  const m = roleModel(i.seat), port = ROLES[i.seat] && ROLES[i.seat].port;
  if (!m || pipeState().up[i.seat] !== m.id || !window.MeridianJobs || !registeredChatPort(port)) return { verdict: "not-here", ok: false, content: "" };
  const body = { model: m.name || "local", messages: i.messages, stream: false, temperature: 0, max_tokens: i.tokens || 160, reasoning_effort: briefly(m), chat_template_kwargs: { enable_thinking: false } };
  const r = await MeridianJobs.http({ url: "http://127.0.0.1:" + port + "/v1/chat/completions", body: body }, { timeoutMs: Math.max(1, ctx.left() * 1000 - 50), prefix: "role" });
  const a = r && r.ok ? coreResult(jobRecord(r)) : { ok: false, message: String(r && r.err || "no answer") };
  return { verdict: a.ok ? "answered" : "failed", ok: !!a.ok, content: a.ok ? a.content.trim().slice(0, 4000) : "", message: a.message || "", used: [m.name] };
}
