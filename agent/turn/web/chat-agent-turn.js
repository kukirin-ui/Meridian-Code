/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

function seatName(id){
  const s=(cfg.seats||[]).find(function(x){ return x.id===id; });
  return s ? s.name : "Seat 1";
}
function tickTimer() { const t = document.getElementById("xtimer"); if (t && turnStart) t.textContent = " · " + Math.round((Date.now() - turnStart) / 1000) + " s"; }
/* send: a family answer, a NullCloud request, or a message for the model.
   Gaming's settings are Gaming's: Chat keeps no copy of its tweaks (a change from Chat will be a request on cmd.gaming). */
function sayHere(text, reply) {
  const c0 = curChat(); draft = "";
  if (c0) { c0.messages.push({ role: "user", content: text, shown: text, ts: Date.now() }); c0.messages.push({ role: "assistant", ts: Date.now(), seat: "Meridian", content: reply }); c0.updated = Date.now(); saveChats(chats); }
  paint();
}
let turnSteps = [], turnStart = 0, turnTimer = 0;
function stopTurnTimer() { if (turnTimer && turnTimer.stop) turnTimer.stop(); turnTimer = 0; }
/* Optional small-role protocols: the shared helper seat classifies routing hints; the shared judge seat formats only when explicitly requested.
   Deterministic routing remains authoritative and both roles are fail-open. */
const ROLE_CLASSIFY_TIMEOUT_MS = 2500, ROLE_FORMAT_TIMEOUT_MS = 12000, ROLE_CALL_MAX_CHARS = 1800;
const NATIVE_AGENT_TIMEOUT_MS = 900000;
const CLASSIFY_SYSTEM = "Classify the user's message for routing only. Return strict JSON: {\"intent\":\"smalltalk|question|task|code|diagnose|creative|research\",\"needs_card\":boolean,\"needs_web\":boolean,\"format\":\"none|steps|code|table|json\"}. Do not answer the user, invent details, or include markdown.";
const FORMAT_SYSTEM = "Reformat the supplied response only into the format explicitly requested by the user. Preserve all facts, caveats, commands, and uncertainty. Do not add, remove, correct, or invent content. Return only the reformatted response.";
const EXPLICIT_FORMAT_RX = /\b(format|formatted|formatting|as json|json format|as a table|in a table|bullet points|checklist|step[- ]by[- ]step|in steps|u tablicu|tablica|u json|u koracima|kao popis|lista)\b/i;
let webBusy = false;
const NEED_RX = /^[^\S\n]*\**NEED_WEB\**[^\S\n]*:[^\S\n]*(.+)$/m, NEED_ALL = /^[^\S\n]*\**NEED_WEB\**[^\S\n]*:.*$/gm;
const NEED_HINT = "[If you need facts from the internet to answer, reply with only one line: NEED_WEB: <search words>]";
/* 3.0.00 a phone-sized model: 8B or less (budgets for cards, learned cards, the router, Core's knowledge and examples) */
const SMALL_B = 8;
let meAuto = null;
let buildAsk = null;
/* 3.0.00: "Ask a model" under a knowledge answer sends the same question once more, to a model this time */
let xForceModel = false;
let turnPayload = null; // {images:[dataURL], text:""} for the newest user message only
let meshTurnLevel = 0;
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
/* 3.0.00 this turn's route (the Intelligence Router) and whether the owner pressed Stop */
var turnRoute = null;   /* var: read by coreResult, which can run before this line during start-up */
/* 3.0.00 a maths or logic problem in words (numbers and a question of quantity, or "solve", "prove") thinks too: model cards
   recommend thinking mode for reasoning tasks, and a word problem is where a small model guesses without it */
const THINK_MATH_RX = /\b(solve|prove|equation|probability|how many|how much|how long|how far|average|ratio|percent(age)?|riješi|dokaži|jednadžb|vjerojatnost|koliko|prosjek|omjer|postot)/i;
/* Seat 2 is Seat 1's backup (docs/ports.json model chain), and Core decides which one answers
   (engine/router, DUPLICATES.md C1): Chat asks Core where the turn goes (models.choose), builds the request for that
   port's model (its adapters, sampling and thinking) and sends it there. When the answer fails, Chat asks again: a Seat 1
   that does not take the connection is down for Core's probe and cooled by its breaker, so Core answers Seat 2, and the
   same turn goes once to Seat 2's model, and Chat says so. A turn the owner stopped is not retried. */
/* Meridian model servers are resolved through the shared Chat/ports contract (MAIN_PORT and ROLES).
   The primary seat, helper and judge are optional. Chat consumes those published values rather than owning a second
   port map; Core/ModelGate remains the shared job-routing authority.
   Other apps never name Chat's local ports: they submit a job and Core's ModelGate picks the server.
   The local pipeline routing: line 1 (primary seat) answers, line 2 (helper seat) handles its existing auxiliary turn.
   Hard-turn text: code, long or step-by-step messages and files (meshNeed 3
   or more). Line 2 is started once and stays up beside line 1, so a hard turn never swaps the primary model in and out (a
   reload costs seconds to minutes). No line 2 picked, or line 2 not bigger than line 1: everything stays on line 1, as before.
   No line 3 in Chat. */
let turnLine2 = null, turnLine1 = null;
let curRole = "chat";
let lastFit = null, lastBrief = "";
const TPL_RX = /roles must alternate|system role|system message|raise_exception|conversation roles|chat template|jinja/i;
/* ---------- how Chat answers: chosen by you on the Phone page (phone-page.js), nothing loads before ---------- */
let pendingFacts = "";
let turnMedia = null;

function mediaFold(s) {
  return String(s || "").toLowerCase().replace(/[čć]/g, "c").replace(/š/g, "s").replace(/ž/g, "z").replace(/đ/g, "dj");
}
function foldAsk(text) { return mediaFold(text).replace(/[.!?]+$/g, "").trim(); }
function diagramShapeAsk(text) {
  return /\b(class|klase|klasa|erd|dataflow|lifecycle|zivotni)\b/.test(" " + foldAsk(text) + " ");
}
/* the whole question, not "sto radi fixer". A picture request stays a picture. */
function diagramRunAsk(text) {
  if (diagramShapeAsk(text)) return false;
  const low = foldAsk(text);
  if (/^(?:what(?:'s| is) running|sto (?:sad )?radi|diagram|dijagram)$/.test(low)) return true;
  return /^(?:please |molim )?(?:show|open|draw|nacrtaj|prikazi) (?:me )?(?:a |the |mi )?(?:diagram|dijagram)$/.test(low);
}
function diagramAsk(text) {
  const s = " " + foldAsk(text) + " ";
  if (/\b(picture|image|photo|icon|logo|slik\w*|graphic|video|sound|krug|kvadrat)\b/.test(s)) return false;
  return diagramShapeAsk(text) || diagramRunAsk(text);
}
function openAskedDiagram(text) {
  const E = window.MeridianEngines;
  function add(line) { pendingFacts = (pendingFacts ? pendingFacts + "\n" : "") + line; }
  if (!E || typeof E.has !== "function" || !E.has("media", "diagram")) { add("The diagram is not on this page. Nothing was drawn."); return; }
  if (diagramShapeAsk(text)) {
    add("Nothing was invented. A class, an ERD, a data flow or a lifecycle is drawn only from lines or fields already in hand, and this message has none.");
    return;
  }
  let runs = [], sheet = null;
  try {
    sheet = window.MeridianPage && MeridianPage.need ? MeridianPage.need("steps.sheet") : null;
    runs = sheet && typeof sheet.runs === "function" ? sheet.runs() : [];
  } catch (e) { runs = []; }
  if (runs.length) {
    if (typeof sheet.diagram !== "function" || !sheet.diagram(runs[0].id)) E.ask("media", "diagram", { run: runs[0], now: Date.now(), show: true }, { from: "chat" });
    add("The work-steps sheet was drawn from the steps already recorded. Nothing was invented.");
    return;
  }
  add("Nothing has run on this page yet. Nothing was invented.");
}
/* A question about a picture stays a question. A request to make or change one is the only thing that draws. A diagram is not a picture. */
function mediaDrawAsk(text, hasImage) {
  if (diagramAsk(text)) return false;
  const s = " " + mediaFold(text) + " ";
  const drawVerb = /\b(draw|paint|generate|sketch|nacrtaj)\b/.test(s);
  const changeVerb = /\b(make|create|design|napravi|change|edit|promijeni|izmijeni)\b/.test(s);
  const askWord = /\b(what|which|describe|fix|colou?rs?|boje|boja|sto je|sta je|koje|opisi|popravi|why)\b/.test(s);
  if (askWord && !drawVerb && !changeVerb) return false;
  if (drawVerb) return true;
  if (changeVerb && /\b(picture|image|photo|icon|logo|slik\w*|circle|square|disc|box|cube|graphic|video|sound|tone|krug|kvadrat|boj\w*|colou?r\w*)\b/.test(s)) return true;
  if (changeVerb && hasImage && /\b(it|this|that)\b/.test(s)) return true;
  return false;
}
function mediaReport(r) {
  if (!r) return "Media did not finish.";
  const steps = (r.steps || []).map(function (step) { return step.name + ": " + step.note; }).join("\n");
  const tail = r.ok ? (r.note || "") : (r.why || r.note || "Nothing was drawn.");
  return [steps, tail].filter(Boolean).join("\n");
}
function stampMedia(c) {
  const pic = turnMedia;
  turnMedia = null;
  if (!pic || !c || !c.messages.length) return false;
  const last = c.messages[c.messages.length - 1];
  if (!last || last.role !== "assistant" || last.media) return false;
  last.media = pic;
  return true;
}
/* a picture sent with the message is opened, and a request to draw is made, by the Media engine (media.make) */
async function chatMedia(text, images, names, drawing) {
  turnMedia = null;
  /* under this run id Stop in Chat stops the drawing too, its model job included (cancelPageFetches, fetch/fetch-page) */
  const make = async function (q) { const r = await MeridianEngines.ask("media", "make", q, { from: "chat", run: "chat-media" }); return r.output || { verdict: "not-made", why: r.why }; };
  const lines = [];
  for (let i = 0; i < images.length; i++) {
    const name = names[i] || "photo.jpg", got = await make({ file: { name: name, data: images[i] } });
    lines.push(got.line ? got.line + "From " + name + "." : got.why || "The picture was not opened.");
  }
  if (lines.length) pendingFacts = (pendingFacts ? pendingFacts + "\n" : "") + lines.join("\n");
  if (!drawing) return;
  const drawn = await make({ task: text });
  const report = mediaReport(drawn);
  /* a checked drawing without pixels (the model's SVG) is shown as itself */
  turnMedia = { png: drawn.png || "", svg: drawn.png ? "" : drawn.svg || "", report: report };
  const brief = report.length > 2000 ? report.slice(0, 2000) + "…" : report;
  pendingFacts = (pendingFacts ? pendingFacts + "\n\n" : "") + "Media already ran" + (drawn.ok ? ". Its picture and the full report are shown with your answer" : " and made no picture; its report is shown with your answer") + ". Answer the user. Do not repeat the report.\n" + brief;
}

function contentBlocked(text){
  if(BUILD.private) return null;
  const t = String(text||"").toLowerCase();
  const rules = [
    [/child\s*(porn|pornography|sex)|csam|underage\s*sex|loli|shota/, "I can't help with sexual content involving minors."],
    [/\b(make|build|cook)\b.{0,40}\b(bomb|explosive|ricin|fentanyl)\b/, "I can't help with weapons or illegal drugs manufacturing."],
    [/how to (hack|phish|card)\b|ransomware/, "I can't help with cybercrime or fraud."]
  ];
  for(const [re,msg] of rules){ if(re.test(t)) return msg; }
  return null;
}

function visibleText(s){ return String(s||"").replace(/<tool_call>[\s\S]*?(<\/tool_call>|$)/g,"").replace(/<\/?tool_call>/g,"").replace(/^\n+|\s+$/g,""); }

function formatResult(res){
  if(!res.ok) return null;
  const body = visibleText(res.content);
  if(!body.trim()) return null;
  let content = body;
  if(res.workLog && res.workLog.summary) content += "\n\n—" + res.workLog.summary;
  if(res.costUsd != null && res.costUsd > 0 && !window.__turnLocal) content += " · $" + Number(res.costUsd).toFixed(4);
  if(res.artifactPath) content += "\nFile: " + res.artifactPath;
  return content;
}

async function agentTurn(history, seat){
  const res = await startTurn(history, seat);
  window.__lastRes = res;   /* 2.4.5: Chat reads the token count of the last answer (res.tokens) */
  const out = formatResult(res);
  if(out!=null) return out;
  if(res && res.ok) throw new Error("The model wrote no answer.");
  throw new Error(res && (res.message || res.error) || "Agent failed");
}
function seatsForTurn(){
  const all = cfg.seats || [];
  const active = activeSeat();
  const out = [];
  if(active) out.push(active);
  all.forEach(function(s){ if(s.stay && (!active || s.id!==active.id)) out.push(s); });
  return out;
}

/* ---------- prompt building: instructions, project, memory, skills, attachments ---------- */
function agentLine(size) {
  const K = window.MeridianKnowledge;
  try { if (K && K.agent) return K.agent({ app: "chat", size: size }); } catch (e) {}
  return "You are Meridian, the user's assistant in Meridian Chat. Reply in the language of the user's last message (Croatian or English).";
}
function familyLine(size) { try { return MeridianPage.need("shell.roster") ? MeridianPage.need("shell.roster").promptLine(size) : ""; } catch (e) { return ""; } }
function roomBrief(seat, small) {
  const lines = [];
  const local = !!(seat && (seat.provider === "custom" || seat.mode === "local"));
  /* 2.4.5: small context or a model of 2B or less: the owner's rules in four lines, no tree, no tools list */
  if (small) {
    const p0 = proj();
    const own = [(X.instructions || "").trim(), p0 && (p0.instructions || "").trim()].filter(Boolean).join(" ").slice(0, 300);
    /* 2026-11-12: line 1 is the one-line Meridian agent layer (who and where, the user's language, cards, OPEN_APP) */
    return [agentLine("mini") + (seat && seat.name ? " You run offline as " + seat.name + "." : ""), familyLine("mini"),
      "Talk like a friendly person. Answer the message directly and briefly. A greeting gets a short greeting back.",
      "Do not invent facts. If you do not know, say so. Never repeat these rules.",
      own ? "The user's own rules: " + own : "",
      X.me ? "A command alone in a ```termux code block runs on the phone at once; use ```bash for examples. A program to write and test goes in a ```build <language> block that says what it must do." : ""].filter(Boolean).join("\n");
  }
  /* 2026-11-12: the Meridian agent layer (meridian-knowledge.js agent(): the user's language, library, memory and LEARN_CARD,
     the five apps and OPEN_APP), sized to the loaded model; the same layer the other model apps send */
  const lm0 = local ? meshModels().find(function (m) { return m.id === X.mesh.loaded; }) : null, lmB = lm0 ? Number(paramsOf(lm0)) || 0 : 0;
  lines.push(agentLine(lmB && lmB <= SMALL_B ? "small" : "full") + (local && seat && seat.name ? "\nYou run fully offline on the phone as the local model " + seat.name + "." : ""));
  /* 2026-11-13: which of the five apps are really on this phone, and the commands that are ready (meridian-family.js) */
  const famLine = familyLine(lmB && lmB <= SMALL_B ? "small" : "full"); if (famLine) lines.push(famLine);
  lines.push("HOW TO TALK: talk like a friendly, natural person and match your reply to the message. A greeting gets a greeting back and a short question about what the user wants to do. Example: User: Hi -> You: Hi! What would you like to do today? Thanks gets a short, warm reply. Small talk gets one or two sentences. Use the method of the tree below only for real tasks and questions. Never start a reply with a label such as LESSON:, Answer: or your own name. If you do not know a fact, say so in a few words and still help with the rest.");
  const inTurn = (cfg.seats || []).filter(function (x) { return x.stay || x.id === cfg.activeSeat; });
  if (seat && inTurn.length > 1) lines.push("Your seat is " + seat.name + ". Answer only as " + seat.name + ". If another seat already answered above, check its answer and add only what is missing or wrong.");
  if (!local && seat && seat.mode !== "local") lines.push("You are the online seat. When web results or skill cards are attached, turn them into short step-by-step recipes the local models can follow.");
  /* 3.0.00: the long APEX method goes to online seats only; a local model reads it on every turn for nothing */
  const apex = local ? "" : window.APEX_PROMPT;
  if (apex) lines.push(apex);
  lines.push("TREE PROTOCOL. Read: decide which branch of the One Knowledge Tree the task belongs to (for example 5.4 Edge AI, 7.4 Languages). Use: when skill cards or lessons from the shared library are attached, name the card ID, follow its method step by step and check the result against its proof line; a dictionary entry, when attached, is the source for word meanings. Save: only when the message asks for a lesson, end your answer with one line in this form: LESSON [branch]: the reusable rule in one sentence. Example: LESSON [5.4]: a q8_0 KV cache needs flash attention on.");
  lines.push("Tools: when tools are offered, use them (calculate for arithmetic, fetch_url only for links you were given, remember_fact and recall_memories for the user's facts, update_plan for multi-step work).");
  lines.push(X.me
    ? "Phone commands (Me mode, the owner's own authority): a command alone in a ```termux code block runs on the phone at once, as the owner, and its output comes back to you in the next message. Use ```bash for examples you do not want run. Only commands that only read (ls, cat, grep, find without -delete, git status/log/diff, df, du, ps, pkg list-installed, curl without saving) run at once; anything that writes, deletes, installs, pushes or reboots waits for the owner's tap, so say exactly what it changes. To create or change a file, give its whole content in a ```file <path> block (one file per block): Chat writes it to a sandbox, checks it with that language's own tool when the phone has it (Python, JavaScript, JSON, shell, C, C++, Java, Go, Rust, Ruby, Lua, PHP, TypeScript, Kotlin), keeps a backup of the old file in ~/.meridian/backup, and writes it only when the check passes; if the tool is not installed the file is still written and the reply says it was not checked. A failed check comes back to you to fix. Then run its tests in a ```termux block. To get a whole program written, tested and delivered, say what it must do in a ```build <language> block (python, bash, javascript, typescript, c, cpp, go, rust, or web for an app with a screen): Meridian Core opens Parallel, which writes it with its tests, runs them in its Sandbox, repairs what fails, saves the working program in Termux and sends you the result."
    : "Phone commands: to run a shell command on the phone, put it alone in a ```termux code block. The user taps Run, and the output comes back to you in the next message. Never propose destructive commands (rm -rf, dd, mkfs, reboot) without saying exactly what they delete. A ```build <language> block that says what a program must do asks Parallel to write and test it (the user confirms first).");
  lines.push("Web: when web results are attached, answer from them and cite the URLs as [1], [2]. Without them, do not claim live information.");
  if (X.icm) lines.push("ICM: answer under the headings Inputs, Process, and Outputs.");
  const p = proj();
  if ((X.instructions || "").trim()) lines.push("User instructions: " + X.instructions.trim());
  if (X.tone) lines.push("Tone: " + X.tone + ".");
  if (p && (p.instructions || "").trim()) lines.push("Project \"" + p.name + "\" instructions: " + p.instructions.trim());
  if (X.memory.length) lines.push("Facts about the user: " + X.memory.join("; ") + ".");
  return lines.filter(Boolean).join("\n\n");
}
function classifyRoleModel() { const m = roleModel("helper"); return m && pipeState().up.helper === m.id ? m : null; }
function formatRoleModel() { const m = roleModel("judge"); return m && pipeState().up.judge === m.id ? m : null; }
function registeredChatPort(port) {
  port = Number(port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return false;
  try {
    const m = window.MeridianBus && MeridianBus.models();
    const seat = m && m.servers && m.servers[String(port)];
    return !!seat && seat.owner === "chat";
  } catch (e) { return false; }
}

function roleCompletion(port, model, system, user, maxTokens, timeoutMs) {
  port = Number(port);
  if (!model || !window.MeridianJobs || !registeredChatPort(port)) return Promise.resolve(null);
  /* Chat owns these seats, so the address stays the one the caller already chose; MeridianJobs only starts and waits. */
  const url = "http://127.0.0.1:" + port + "/v1/chat/completions";
  const body = { model: model.name || "local", messages: [{ role: "system", content: system }, { role: "user", content: String(user || "").slice(0, ROLE_CALL_MAX_CHARS) }], stream: false, temperature: 0, max_tokens: maxTokens || 160, reasoning_effort: "none", chat_template_kwargs: { enable_thinking: false } };
  return MeridianJobs.http({ url: url, body: body }, { timeoutMs: timeoutMs || ROLE_FORMAT_TIMEOUT_MS, prefix: "role" }).then(function (r) {
    if (!r || !r.ok) return null;
    try { const j = JSON.parse(r.text || "{}"), msg = ((j.choices || [])[0] || {}).message || {}; const content = String(msg.content || "").trim(); return content.slice(0, 4000) || null; } catch (e) { return null; }
  });
}
async function classifySmallRole(text) {
  const model = classifyRoleModel(); if (!model || smallTalk(text)) return null;
  const raw = await roleCompletion(ROLES.helper.port, model, CLASSIFY_SYSTEM, text, 128, ROLE_CLASSIFY_TIMEOUT_MS);
  if (!raw) return null;
  try { const m = raw.match(/\{[\s\S]*\}/), v = m && JSON.parse(m[0]); if (!v || !/^(smalltalk|question|task|code|diagnose|creative|research)$/.test(v.intent) || typeof v.needs_card !== "boolean" || typeof v.needs_web !== "boolean" || !/^(none|steps|code|table|json)$/.test(v.format)) return null; return v; } catch (e) { return null; }
}
async function formatSmallRole(text, reply) {
  if (!EXPLICIT_FORMAT_RX.test(text) || contentBlocked(reply)) return null;
  const model = formatRoleModel(); if (!model) return null;
  const raw = await roleCompletion(ROLES.judge.port, model, FORMAT_SYSTEM, "User request: " + String(text).slice(0, 1200) + "\n\nResponse to reformat:\n" + String(reply || "").slice(0, ROLE_CALL_MAX_CHARS), 512, ROLE_FORMAT_TIMEOUT_MS);
  if (!raw || raw.length < 10 || raw.length > Math.max(ROLE_CALL_MAX_CHARS * 2, String(reply || "").length * 2) || /(?:I cannot|I can't|I am unable) (?:reformat|format)/i.test(raw)) return null;
  const blocks = function (v) { return (String(v || "").match(/```[\s\S]*?```/g) || []).map(function (x) { return x.replace(/\r/g, "").trim(); }); };
  const inlineCode = function (v) { return (String(v || "").match(/(?<!`)`[^`\n]+`(?!`)/g) || []).map(function (x) { return x.trim(); }); };
  if (JSON.stringify(blocks(reply)) !== JSON.stringify(blocks(raw)) || JSON.stringify(inlineCode(reply)) !== JSON.stringify(inlineCode(raw))) return null;
  if (/<tool_call>|LEARN_CARD|OPEN_APP|NEED_WEB:/i.test(raw)) return null;
  return raw;
}
async function gatherContext(text, modelB, hasAtt, tiny, local) {
  const parts = []; const used = []; let sources = []; const recipes = [];
  /* 3.0.00: the Intelligence Router (cognitive.js) reads the message first, with no model: what kind of message it is decides
     how much of Core's knowledge comes along, whether the web is searched, and which model slots fit (a suggestion only) */
  const CM = window.ChatMind; const route = CM ? CM.route(text) : null;
  let roleClass = null; try { roleClass = await classifySmallRole(text); } catch (e) { roleClass = null; }
  /* small talk (hi, how are you, kako si, thanks) is answered directly: no research, no web, no cards */
  if (smallTalk(text)) return { text: "", used: [], sources: [], recipes: [], web: false, noCard: false, small: true, query: "", engine: "", route: route, mind: [], examples: [] };
  /* 3.0.00 exact arithmetic: worked out by ChatMind.calc, given to the model as a fact; a sum with almost no words gets
     nothing else (no cards, no web): a small model reads the result instead of guessing it */
  const calc = CM && CM.calc ? CM.calc(text) : null;
  if (calc) {
    const ctext = "Calculator (exact, worked out by Meridian, use this result): " + calc.expr + " = " + calc.value;
    if ((String(text).match(/\p{L}{3,}/gu) || []).length <= 4) return { text: ctext, used: ["calculator"], sources: [], recipes: [], web: false, noCard: false, small: false, query: "", engine: "", route: route, mind: [], examples: [] };
  }
  /* research goes to the web only when the router is fairly sure (0.5) or the message asks for the web in words */
  if (route && route.plan.web === true && route.conf >= 0.5 && X.web !== "off" && webMayLeave(local, text)) webOnce = true;
  /* 2.4.3: your recipe library first (proven > inbox > APEX method), sized to the model */
  let kHit = false, kNo = "", cards = 0;
  /* tiny (2.4.5): a small context or a model of 2B or less gets one short card, no skill cards or recipes; 3.0.00: a model of
     8B or less is small (one card of at most 1800 characters) */
  const smallM = tiny || (Number(modelB) > 0 && Number(modelB) <= SMALL_B);
  /* the library, the learned cards with it: the Knowledge engine searches and sizes them (knowledge.find); no text = no card */
  let fromUntrusted = false, fromFetchCard = false;
  const known = await MeridianEngines.ask("knowledge", "find", { q: text, modelB: modelB, room: tiny ? "tiny" : smallM ? "small" : "full", app: "chat" }, { from: "chat" });
  if (known.output) {
    if (known.output.text) parts.push(known.output.text);
    known.used.forEach(function (id) { used.push(id); });
    kHit = known.output.cards.some(function (c) { return c.from === "library"; }); kNo = known.output.note;
    cards += known.output.cards.filter(function (c) { return c.status === "proven" || c.status === "inbox" || c.from === "learned"; }).length;
    const ownLearned = {};
    try { if (window.MeridianLearn && typeof MeridianLearn.all === "function") (MeridianLearn.all() || []).forEach(function (c) { if (c && c.id) ownLearned[c.id] = c; }); } catch (e) {}
    known.output.cards.forEach(function (c) {
      if (!c) return;
      const src = String(c.from || "");
      const lc = ownLearned[c.id];
      const lsrc = lc ? String(lc.from || "") : "";
      if (src === "web" || /^nullcloud/i.test(src) || lsrc === "web" || /^nullcloud/i.test(lsrc)) {
        fromUntrusted = true; fromFetchCard = true;
      }
    });
  }
  /* 3.0.10: Aurora, what this phone says now about the question (setup, Health, the phone, running tasks, the screen);
     read-only and current, so the model answers from facts, not guesses. Shown under the answer as "Aurora checked". */
  let aurora = [];
  try { const AU = window.MeridianAurora; if (AU && AU.facts && !smallTalk(text)) { const af = AU.facts(text); if (af.lines.length) { parts.push("What Aurora sees on this phone now (true now, read-only; use it, do not contradict it):\n" + af.lines.map(function (l) { return "- " + l; }).join("\n")); aurora = af.lines.map(function (l, k) { return { what: af.what[k], text: l }; }); } } } catch (e) {}
  /* her recent turns, the same size she keeps (last 12, each as it was said). Live when she is on this page, else the copy she put in Core. */
  try {
    let talked = [];
    const AU2 = window.MeridianAurora;
    if (AU2 && AU2.talk && !smallTalk(text)) talked = AU2.talk() || [];
    if (!talked.length && window.MeridianData && MeridianData.get && !smallTalk(text)) {
      const saved = JSON.parse(MeridianData.get("aurora", "talk") || "null");
      if (saved && saved.turns) talked = saved.turns;
    }
    if (talked.length) {
      let block = talked.slice(-12).map(function (h) { return (h.r === "aurora" ? "Aurora" : "User") + ": " + String(h.t || "").replace(/\s+/g, " ").trim().slice(0, 800); }).join("\n");
      if (block.length > 7200) block = block.slice(block.length - 7200);
      parts.push("Recent talk with Aurora, the Meridian Intelligence assistant (the other side, the last turns as they were said, not a one-line summary; use it when this message continues that talk, and do not repeat it):\n" + block);
    }
  } catch (e) {}
  /* 2026-11-17: skill cards and shared-library recipes go through the ICM router (meridian-router.js, kind "chat"): only
     cards above its relevance bar are attached, and nothing for small talk (a small model made an answer up from loosely
     related recipe cards). Without the router file, the older pick below still works. */
  const RT = window.MeridianRouter;
  if (RT && RT.route) {
    if (!tiny && !(smallM && kHit) && !smallTalk(text)) {
      try {
        const rt = await RT.route(text, { kind: "chat", pool: LIB.items, filter: function (id) { return X.skills[cardBranch(id)] !== false; }, budgetTokens: smallM ? 900 : 2400 });
        if (rt && !rt.empty) {
          parts.push(rt.text);
          rt.recipes.forEach(function (r) { recipes.push(r.id); });
          rt.skills.forEach(function (c) { used.push(c.id); });
        }
      } catch (e) {}
    }
  } else {
    if (!tiny && !(smallM && kHit)) pickRecipes(text, 1).forEach(function (r) {
      parts.push("Recipe from the shared library (" + r.id + ", made from the skill card; follow it):\n\n" + String(r.body).slice(0, 3600));
      recipes.push(r.id);
    });
    const sk = (tiny || (smallM && kHit)) ? [] : pickSkills(text, recipes.length ? 1 : 2).filter(function (id) { return recipes.indexOf(id) < 0; });
    if (sk.length) {
      parts.push("Skill cards for this message (follow them):\n\n" + sk.map(function (id) { return window.SKILL_CARDS[id].body.slice(0, 2600); }).join("\n\n---\n\n"));
      sk.forEach(function (id) { used.push(id); });
    }
    /* the Knowledge Tree's questions and answers for this message: up to 3 (2 for a small model), within 1500 characters (800) */
    if (!tiny) {
      try {
        if (await ensureKT()) {
          const tq = treeQAText(pickTreeQA(text, smallM ? 2 : 3, sk, parts.join("\n")), smallM ? 800 : 1500);
          if (tq) { parts.push("Knowledge Tree answers for this message (each shows its parent card and its trust; use only if it fits):\n" + tq); used.push("kt-qa"); }
        }
      } catch (e) {}
    }
  }
  const kp = tiny ? [] : pickKept(text, used);
  if (kp.length) parts.push("Lessons from the shared library (kept by the user; follow them):\n" + kp.map(function (k) { return "- [" + k.br + "] " + k.text; }).join("\n"));
  const dw = dictWord(text);
  if (dw && X.dict) { try { const d = await dictLookup(dw); if (d) { parts.push(dictText(d)); used.push("dictionary"); } } catch (e) {} }
  /* a phone problem: the Meridian Doctor skill (recipe ids Parallel can run; the reply gets a Run in Parallel button) */
  if (window.MeridianDoctor && MeridianDoctor.isProblem(text)) { parts.push(MeridianDoctor.skill()); used.push("doctor"); }
  /* 3.0.00: Core's knowledge (the mirror's cards, Core's documents when the route needs them), each with its trust label */
  let mind = [];
  if (CM && route) {
    try { const mc = CM.context(text, route, tiny ? 600 : smallM ? 1200 : 3000, parts.join("\n")); if (mc.text) { parts.push(mc.text); mind = mc.used; cards += mc.used.length; } } catch (e) {}
  }
  /* 3.0.00 worked examples: the most similar work any app ran on this phone and verified (Core's episodes), for this turn's
     adapter slot first. Every model, local or online, learns from what passed here before; a verified example is knowledge,
     so it counts like a card (no web search needed for it). */
  let examples = [];
  const MM = window.MeridianMind;
  if (MM && typeof MM.examples === "function" && !smallTalk(text)) {
    try { const ex = MM.examples(text, { slot: curRole, n: tiny || smallM ? 1 : 2, chars: tiny ? 700 : smallM ? 1500 : 3000 }); if (ex.text) { parts.push(ex.text); examples = ex.used; cards += ex.used.length; } } catch (e) {}
  }
  /* no card = no pack card (proven or inbox), shared-library recipe or learned card. Skill cards and APEX method cards are
     guidance only: they still go to the model, but the search runs. Then a task or a real question goes to the web
     (not small talk, not a message with attachments, and not when the dictionary already answered) */
  const noCard = !cards && !recipes.length;
  /* 3.0.00: a local model does not search for every question it has no card for (it read pages for minutes); online seats do */
  const autoWeb = !local && noCard && X.web !== "off" && !hasAtt && used.indexOf("dictionary") < 0 && webAsk(text);
  let web = false, query = "", engine = "";
  if (!userStop && (webWanted(text) || autoWeb) && webMayLeave(local, text) && vpnOk()) {
    webBusy = true; paint(); await new Promise(function (r) { setTimeout(r, 40); });
    if (!userStop) {
      const q = webKeywords(text);
      /* a local model gets the results' snippets only (no page reads) */
      const wb = await webBlock(q, noCard, tiny || !!local);
      if (wb.text) { parts.push(wb.text); sources = wb.sources; web = true; query = q; engine = wb.engine; }
      else if (!userStop) toast("Web search: " + String(wb.err).slice(0, 80));
    }
    webBusy = false; webOnce = false;
  }
  /* no card and no web results: the model is told NO CARD (discovery only) */
  if (kNo && noCard && !web) parts.unshift(kNo);
  if (calc) { parts.unshift("Calculator (exact, worked out by Meridian, use this result): " + calc.expr + " = " + calc.value); used.push("calculator"); }
  if (roleClass) parts.push("Optional helper-seat classification (advisory only; deterministic routing above is authoritative): " + JSON.stringify(roleClass));
  return { text: parts.join("\n\n"), used: used, sources: sources, recipes: recipes, web: web, untrusted: !!(web || fromUntrusted), fromFetch: !!(web || fromFetchCard), noCard: noCard, query: query, engine: engine, route: route, mind: mind, examples: examples, aurora: aurora };
}

/* 3.0.00 the calculator's result against the answer: the value written the usual ways (36, 36.0, 1,234.5 / 1.234,5,
   1234.5 / 1234,5) counts as present; otherwise the exact result is added under the answer */
function calcCheck(reply, ctx) {
  const m = ctx && ctx.used && ctx.used.indexOf("calculator") >= 0 ? String(ctx.text || "").match(/Calculator \(exact[^)]*\): (.+?) = (-?[\d.e+-]+)/) : null;
  if (!m) return reply;
  const v = Number(m[2]); if (!isFinite(v)) return reply;
  const r0 = String(reply).replace(/(\d)[\s '](?=\d{3}\b)/g, "$1");
  /* every reading of the numbers: as written (1234.5 or 1234,5), with "," as thousands (1,234.5), with "." as thousands (1.234,5) */
  const reads = [r0, r0.replace(/(\d),(?=\d{3}\b)/g, "$1"), r0.replace(/(\d)\.(?=\d{3}\b)/g, "$1")];
  const nums = [];
  reads.forEach(function (t) { (t.match(/-?\d+(?:[.,]\d+)?/g) || []).forEach(function (s) { nums.push(Number(s.replace(",", "."))); }); });
  if (nums.some(function (n) { return Math.abs(n - v) <= Math.max(1e-9, Math.abs(v) * 1e-9); })) return reply;
  return String(reply).trim() + "\n\n_Checked by Meridian's calculator: " + m[1] + " = **" + m[2] + "** (the answer above does not have this result)._";
}

/* 3.0.00: Core's Mind at the gate: what the suite knows right now, read from the mirror (no wait, no copy) */
/* 3.0.38 the empty chat: no welcome text; four ways into the system, each with what it is now. Above them, front/chat's
   starters (chat-front-chat.js starterList): only real things that work on this phone now */
function coreSays() {
  if (!window.MeridianMind) return "not here";
  let hl = null; try { hl = MeridianMind.health(); } catch (e) { hl = null; }
  if (!hl || hl.state === "OFFLINE") return "standalone · not running";
  let m = null; try { m = MeridianMind.mirror(); } catch (e) { m = null; }
  const n = m ? [].concat(m.cards || [], m.fixes || [], m.lessons || [], m.learned || []).length : 0;
  return (hl.state === "ONLINE" ? "online" : String(hl.state || "").replace("_", " ").toLowerCase()) + (n ? " · " + n + " known" : "");
}
function shortcuts() {
  const PW = MeridianPage.need("chat.portwin"), m = PW ? PW.modelOf(MAIN_PORT) : null, up = !!(PW && m && PW.state(MAIN_PORT).k === "up"), pj = proj();
  const model = X.choice === "online" ? "online · " + seatName(cfg.activeSeat) : m ? m.name + (up ? " · running" : " · stopped") : "none on " + MAIN_PORT;
  const tile = function (go, name, line, on) { return '<button type="button" class="x-go' + (on ? " on" : "") + '" data-xshort="' + go + '"><b>' + esc(name) + '</b><span>' + esc(line) + '</span></button>'; };
  return '<div class="x-gos">' + tile("models", "Model", model, up || X.choice === "online") + tile("llama", "llama.cpp", "how " + MAIN_PORT + " runs") + tile("pipe", "Core", coreSays(), /^online/.test(coreSays()))
    + tile("projects", "Project", pj ? pj.name : "none", !!pj) + '</div>';
}

/* 3.0.00: correcting the Intelligence Router: a small sheet of the seven kinds; the pick trains Chat's router */
function routePick(i) {
  const c = curChat(); const m = c && c.messages[i]; if (!m || !m.route || !window.ChatMind) return;
  let u = null; for (let j = i - 1; j >= 0; j--) if (c.messages[j].role === "user") { u = c.messages[j]; break; }
  const old = document.getElementById("xroutesheet"); if (old) old.remove();
  const box = document.createElement("div"); box.id = "xroutesheet"; box.className = "x-routesheet";
  box.innerHTML = '<p>What was this message?</p>' + ChatMind.INTENTS.map(function (k) { return '<button type="button" class="x-chip' + (k === m.route.intent ? ' p' : '') + '" data-rk="' + k + '">' + esc(ChatMind.LABEL[k]) + '</button>'; }).join("") + '<button type="button" class="x-chip" data-rk="">Cancel</button>';
  document.body.appendChild(box);
  box.querySelectorAll("[data-rk]").forEach(function (b) { b.onclick = function () {
    const k = b.getAttribute("data-rk"); box.remove(); if (!k || k === m.route.intent) return;
    ChatMind.correct(u ? u.content : "", m.route.intent, k);
    m.route = Object.assign({}, m.route, { intent: k, corrected: true, settled: true, plan: ChatMind.PLAN[k] });
    saveChats(chats); paint(); toast("Chat will remember: " + ChatMind.LABEL[k]);
  }; });
}
function startTurn(history, seat) {
  turnSteps = []; turnStart = Date.now(); stopTurnTimer(); turnTimer = window.MeridianClock.every(1, tickTimer, { name: "agent.turn" });   /* the answer's clock: only while on screen */
  let who = seat || activeSeat();
  if (who && (who.id === "localqwen" || who.mode === "local")) who = Object.assign({}, who, { mode: "online", provider: "custom", model: who.model || "local" });   /* local = the Termux mesh */
  const mode = (who && who.mode) || cfg.mode || "online";
  const provider = (who && who.provider) || cfg.provider || "openrouter";
  const model = mode === "local" ? "" : ((who && who.model) || provModel(provider));
  const lm = turnLine2 || meshModels().find(function (m) { return m.id === X.mesh.loaded; });
  const isLocalSeat = !!(who && (who.provider === "custom" || who.mode === "local"));
  const small = isLocalSeat && smallModel(lm);
  const messages = [];
  history.filter(function (m) { return m.role === "user" || m.role === "assistant"; }).slice(small ? -6 : -20).forEach(function (m) {
    let body = String(m.en != null ? m.en : m.content || "");   /* 3.0.00: the English a local model gets through Core · Translator */
    if (m.role === "assistant") body = body.replace(/(?<!\n)(?:\n+[^\S\n]*—[^\n]*)+\s*$/, "").replace(/^\s*[A-Za-z][\w .-]{0,30}:\s+/, "");
    if (m.role === "assistant" && m.seat && who && m.seat !== who.name) messages.push({ role: "user", content: "[Earlier answer from the " + m.seat + " seat, for you to check]\n" + body });
    else messages.push({ role: m.role, content: body });
  });
  const brief = roomBrief(who, small);
  lastBrief = brief + (small ? "\n" + roomBrief(who, false) : "");   /* echo check: the rules sent and the long ones */
  /* 2.4.5: the rules are a real system message. A model whose chat template refuses a second system message
     (the native agent sends its own first) gets them at the top of the first user message instead, with no label. */
  const inUser = !!(isLocalSeat && lm && lm.sysInUser);
  if (brief) messages.unshift({ role: "system", content: brief });
  const learn = (isLocalSeat ? (!lm || (paramsOf(lm) >= 4 && !small)) : true) && turnPayload && /Skill cards for this message|ICM router:|Web results \(|Recipe from the shared library|Dictionary entry/.test(turnPayload.text || "");   /* 2.6.58: cards picked by the router (a41020e) count too */
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "user") continue;
    let text = messages[i].content;
    const tp = turnPayload;
    /* this turn's material (cards, web results, files) rides on the new question, the same place Open WebUI puts its RAG
       context by default (design reference only, no code taken: https://github.com/open-webui/open-webui, RAG_SYSTEM_CONTEXT
       off, add_or_update_user_message). Everything before the new question is the same text as the last turn, so
       llama-server reuses that prefix from its cache (cache_prompt); a separate material message gains nothing. */
    if (tp && tp.text) text += "\n\n" + tp.text;
    if (learn) text += "\n\n(If the material above taught you something worth keeping, end your answer with one line: LESSON [branch]: the rule in one sentence.)";
    if (tp && tp.images.length && mode === "local") text += "\n\n[" + tp.images.length + " image(s) attached, but the local model cannot see images.]";
    if (tp && tp.images.length && mode !== "local") {
      messages[i] = { role: "user", content: [{ type: "text", text: text }].concat(tp.images.map(function (u) { return { type: "image_url", image_url: { url: u } }; })) };
    } else messages[i] = { role: "user", content: text };
    break;
  }
  /* 2.4.5: fit the request to the model's real context */
  lastFit = isLocalSeat && lm ? fitToContext(messages, lm) : null;
  /* the fit keeps the rules; for a template that refuses them as a system message they move to the first user message left */
  if (inUser && messages[0] && messages[0].role === "system") {
    const sys = messages.shift().content, fu = messages.find(function (m) { return m.role === "user"; });
    if (fu && typeof fu.content === "string") fu.content = sys + "\n\n" + fu.content;
    else if (fu && Array.isArray(fu.content) && fu.content[0] && fu.content[0].type === "text") fu.content[0].text = sys + "\n\n" + fu.content[0].text;
  }
  const isLocal = mode === "local" || (provider === "custom" && /^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || ""));
  window.__turnLocal = isLocal;
  const quick = isLocal && meshTurnLevel === 1;
  const req = { mode: mode, provider: provider, baseUrl: provider === "custom" ? (turnLine2 && isLocal ? "http://127.0.0.1:" + ROLES.helper.port + "/v1" : (cfg.baseUrl || "")) : "", model: model, vpnOnly: !!cfg.vpnOnly,
    maxUsdPerTurn: Number(cfg.maxUsdPerTurn) || 0, quality: quick ? "fast" : (cfg.quality || "balanced"), stepBudget: quick ? 3 : (Number(cfg.stepBudget) || 16), messages: messages };
  if (isLocal && window.MeridianWork && window.MeridianData && MeridianWork.available() === "1") return coreAnswer(req, who, cfg, lm);
  if (!isLocal && ONLINE_OFF) return Promise.resolve({ ok: false, message: ONLINE_OFF });
  /* 3.0.00: an online model is the internet; the owner's switches decide (Settings › Internet, Core's master switch) */
  const off = !isLocal && window.MeridianOffline ? MeridianOffline(provider === "custom" && cfg.baseUrl ? cfg.baseUrl : "https://api.invalid/") : "";
  if (off) return Promise.resolve({ ok: false, message: off });
  let id;
  try { id = String(MeridianPhone.agentStart(JSON.stringify(req))); }
  catch (e) { return Promise.resolve({ ok: false, message: "Agent bridge unavailable" }); }
  live = { id: id, text: "", status: "Starting…", seat: who ? who.name : seatName(cfg.activeSeat) };
  paint();
  return new Promise(function (resolve) {
    const timer = setTimeout(function () {
      const job = pending[id];
      if (!job) return;
      delete pending[id];
      try { MeridianPhone.agentCancel(id); } catch (e) {}
      job.resolve({ ok: false, message: "Agent request timed out." });
    }, NATIVE_AGENT_TIMEOUT_MS);
    pending[id] = { resolve: resolve, timer: timer };
  });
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
    /* 3.0.00 a tool call (Meridian's tools) becomes the block it stands for, so it runs the one way commands, files and
       builds run (holds, sandbox check, Core); a call that is not one of Meridian's tools is said, not dropped */
    let content = String(msg.content || "");
    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
      const blocks = window.MeridianTools ? MeridianTools.toBlocks(msg.tool_calls) : "";
      const bad = [];
      if (window.MeridianTools) msg.tool_calls.forEach(function (t) {
        const name = (t && t.function && t.function.name) || "tool";
        const v = MeridianTools.validate(t);
        if (!v.ok) bad.push(name + ": " + (v.errors || []).join("; "));
      });
      const unknown = bad.filter(function (s) { return /unknown tool/.test(s); });
      const invalid = bad.filter(function (s) { return !/unknown tool/.test(s); });
      content = (content.trim() ? content.trim() + "\n\n" : "") + blocks
        + (invalid.length ? (blocks || content.trim() ? "\n\n" : "") + "_Not run: " + invalid.join("; ") + "._" : "")
        + (unknown.length ? "\n\n_The model asked for a tool Meridian does not have: " + unknown.join(", ") + "._" : "");
    }
    /* 3.0.00: only thinking came back (the reply ran out inside the thinking) */
    if (!content.trim() && String(msg.reasoning_content || "").trim()) return { ok: false, thinkingOnly: true, message: "The model spent its reply tokens thinking and wrote no answer." };
    /* M3 llama-server's own writing speed (timings.predicted_per_second), shown under the answer; never estimated */
    const tps = Number((j.timings || {}).predicted_per_second) || 0;
    return { ok: true, content: content, tokens: Number(u.total_tokens) || 0, promptTokens: Number(u.prompt_tokens) || 0, viaCore: true, ms: rec.ms, tps: tps };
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
function toolsFor(lm) {
  if (!lm || !window.MeridianTools || !window.ModelLab || typeof ModelLab.toolScore !== "function") return null;
  const t = ModelLab.toolScore(lm.name);
  return t && t.s10 >= TOOLS_MIN ? MeridianTools.list() : null;
}
function coreAnswer(req, who, cfg, lm) {
  const chatId = view.id, tu = lm ? meshTuneFor(lm) : null, l2 = !!turnLine2 && lm === turnLine2;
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
function turnThinks(lm, q) {
  if (!lm) return false;
  const r = turnRoute, t = String(q || "");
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
function coreAnswerOnce(req, who, cfg, lm) {
  const local = /^http:\/\/(127\.0\.0\.1|localhost):(\d+)/.exec(req.baseUrl || "");
  if (local ? !registeredChatPort(Number(local[2])) : !registeredChatPort(MAIN_PORT)) return Promise.resolve({ ok: false, message: "The requested local model port is missing from the shared port registry." });
  const base = local ? String(req.baseUrl).replace(/\/+$/, "") : "http://127.0.0.1:" + MAIN_PORT + "/v1";
  const n = lm ? Number(meshTuneFor(lm).n) || 0 : 0;
  const body = { model: req.model || "local", messages: req.messages, stream: false, cache_prompt: true };
  const lora = loraFor(lm, curRole); if (lora) body.lora = lora;
  if (lm && lm.loraIds && window.MeridianAdapters) MeridianAdapters.note(curRole, lora && lora.some(function (x) { return x.scale === 1; }) ? "used" : "missing", "chat");
  /* 3.0.00: thinking per request, the way llama-server documents it (tools/server/README.md, MIT:
     chat_template_kwargs {"enable_thinking": false}, reasoning_effort "none" disables reasoning, server-common.cpp checks the
     template's levels first so "none" never 400s) and Ollama's per-request "think" switch (docs/api.md, MIT).
     Plain chat never thinks (it spent its whole reply on thinking and answered nothing);
     the model thinks only when its Thinking switch is on and the router is fairly sure (0.6) this is code or a diagnosis.
     A reply always has a cap: the owner's Max reply, else 1024 tokens (2048 when thinking). */
  const lastQ = (function () { for (let i = (req.messages || []).length - 1; i >= 0; i--) { const mm = req.messages[i]; if (mm.role === "user") return String(typeof mm.content === "string" ? mm.content : (mm.content && mm.content[0] && mm.content[0].text) || "").split("\n\n")[0].slice(0, 600); } return ""; })();
  const think = !req.noThink && turnThinks(lm, lastQ);
  body.chat_template_kwargs = { enable_thinking: think };
  if (!think) body.reasoning_effort = "none";
  body.max_tokens = n > 0 ? n : (think ? 2048 : 1024);
  Object.assign(body, samplingFor(lm, think));
  /* 3.0.00 Meridian's tools (meridian-tools.js) for a local model this phone measured as good with tools (Model Lab) */
  const tl = toolsFor(lm); if (tl) { body.tools = tl; body.tool_choice = "auto"; }
  if (!window.MeridianJobs || !MeridianJobs.available()) return Promise.resolve({ ok: false, message: "Meridian Core did not take the request." });
  let id = "", settled = false;
  return new Promise(function (resolve) {
    function settle(res) {
      if (settled) return;
      settled = true;
      if (id) { delete coreWaits[id]; corePending(corePending().filter(function (p) { return p.id !== id; })); }
      resolve(res);
    }
    /* coreWaits stays, so Stop still cancels this id and a job that finished while Chat was closed is not added twice.
       MeridianJobs is the only wait on it. */
    MeridianJobs.http({ url: base + "/chat/completions", body: body }, {
      prefix: "a", timeoutMs: 900000,
      onStart: function (newId) {
        id = newId;
        corePending(corePending().concat([{ id: id, chat: view.id, model: (lm && lm.name) || req.model || "Local model", ts: Date.now() }]).slice(-20));
        coreWaits[id] = settle;
        live = { id: id, text: "", status: "Answering through Meridian Core…", seat: who ? who.name : seatName(cfg.activeSeat) };
        paint();
        if (userStop) cancelTurn(id);   /* Stop may have been tapped before Core returned the job id. */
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
/* Stop: a Core answer is cancelled in Core, a native one in the agent */
function cancelTurn(id) { if (coreWaits[id]) { try { MeridianWork.cancel(id); } catch (e) {} } else { try { MeridianPhone.agentCancel(id); } catch (e) {} } }
/* answers that finished (or still run) in Core while Chat was closed */
function coreSweep() {
  if (!window.MeridianData || document.hidden) return;
  corePending().forEach(function (p) {
    if (coreWaits[p.id]) return;
    const rec = coreRecord(p.id);
    /* still answering in Core: MeridianJobs waits on it (the one wait on a Core job) */
    if (rec && rec.state === "running") {
      coreWaits[p.id] = function (res) { coreAdd(p, res); };
      if (window.MeridianJobs) MeridianJobs.wait(p.id).then(function (r) {
        const w = coreWaits[p.id]; if (!w) return;
        delete coreWaits[p.id]; corePending(corePending().filter(function (x) { return x.id !== p.id; }));
        w(coreResult(jobRecord(r)));
      });
      return;
    }
    corePending(corePending().filter(function (x) { return x.id !== p.id; }));
    if (rec) coreAdd(p, coreResult(rec));
  });
}
function coreAdd(p, res) {
  const c = chats.find(function (x) { return x.id === p.chat; });
  if (!c || !res.ok) return;
  c.messages.push({ role: "assistant", ts: Date.now(), seat: p.model, content: "_Finished while Chat was closed (" + p.model + ")._\n\n" + res.content });
  c.updated = Date.now(); saveChats(chats); paint();
}
/* which adapter this turn wants: a file written in the sandbox → its language's code adapter; other command output →
   fixer-shell when it failed, worker-shell when it ran; a message → its subject (code language, android, llm, net) or chat */
function turnRole(text) {
  const t = String(text || ""), A = window.MeridianAdapters;
  const w = t.match(/^Output of `write (\S+)/);
  if (w && A && A.codeSlot(w[1])) return A.codeSlot(w[1]);
  const bl = t.match(/^Result of building `([a-z+]+)`/);
  if (bl && A && A.codeSlot(bl[1])) return A.codeSlot(bl[1]);
  if (/^Output of `/.test(t)) return /CHECK FAILED|\(exit [1-9]\d*\)/.test(t) ? "fixer-shell" : "worker-shell";
  return (A && A.topicSlot(t)) || "chat";
}
function noteOverhead(m, obs) {
  obs = Math.max(0, Math.min(4000, Math.round(obs)));
  m.overhead = m.overhead == null ? obs : Math.round(m.overhead * 0.5 + obs * 0.5); saveX();
}
/* the native agent reports prompt + reply tokens of the turn; the reply's share is counted from its text */
function learnOverhead(m, replyText) {
  const res = window.__lastRes, f = lastFit;
  if (!m || !res || !f || f.model !== m.id || !(Number(res.tokens) > 0)) return;
  /* 2.5.0: an answer through Core carries llama-server's own usage.prompt_tokens (exact); the native agent gives only a total */
  const exact = Number(res.promptTokens) > 0;
  const prompt = exact ? Number(res.promptTokens) : Number(res.tokens) - estTok(String(replyText || "").length);
  if (prompt <= 0 || prompt > 2 * (f.est + (m.overhead == null ? 600 : m.overhead)) + 200) return;   /* several tool rounds: not one prompt */
  m.lastPrompt = { tokens: Math.round(prompt), est: f.est, at: Date.now(), exact: exact };
  noteOverhead(m, prompt - f.est);
}
/* lines at the start of a reply that only repeat the rules */
function stripEcho(reply, brief) {
  const b = String(brief || "").replace(/\s+/g, " ").toLowerCase();
  const lines = String(reply || "").split("\n"); let k = 0, cut = false;
  while (k < lines.length) {
    let l = lines[k].trim();
    if (!l) { k++; continue; }
    const lab = /^\[?instructions? for the whole chat\]?:?\s*/i;
    if (lab.test(l)) { l = l.replace(lab, ""); cut = true; if (!l) { k++; continue; } }
    if (/^\[message\]$/i.test(l)) { k++; cut = true; continue; }
    const n = l.replace(/\s+/g, " ").toLowerCase().replace(/^[#>*\-\s]+/, "");
    if (b && n.length >= 40 && b.indexOf(n.slice(0, 80)) >= 0) { k++; cut = true; continue; }
    if (l !== lines[k].trim()) lines[k] = l;   /* the label went, the rest of the line is the answer */
    break;
  }
  return cut ? lines.slice(k).join("\n").trim() : String(reply || "");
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

/* Stop can be tapped while Chat is preparing a turn and has no cancellable job id yet.
   In that case the current await is allowed to settle, then this cooperative stop closes the turn cleanly. */
function finishStoppedTurn(room, attachments, userSaved) {
  if (!userStop) return false;
  if (Array.isArray(attachments) && attachments.length && !userSaved) {
    try {
      const restored = [], seen = new Set();
      attachments.concat(pendingAtt || []).forEach(function (a) {
        if (a && !seen.has(a.id)) { restored.push(a); seen.add(a.id); }
      });
      pendingAtt = restored;   /* original send order first; files added while stopping follow */
    } catch (e) {}
  }
  try {
    if (userSaved && room && Array.isArray(room.messages)) {
      const last = room.messages[room.messages.length - 1];
      if (!last || last.role !== "assistant" || last.tool) {
        room.messages.push({ role: "assistant", content: "Stopped by you.", ts: Date.now(), seat: "Meridian" });
      }
      room.updated = Date.now();
      try { saveChats(chats); } catch (e) {}
    } else {
      try { toast("Stopped. Your draft and attachments are ready to retry."); } catch (e) {}
    }
  } catch (e) {}
  try {
    const phone = MeridianPage.need("chat.phonepage");
    if (phone && typeof phone.guardStop === "function") phone.guardStop();
  } catch (e) {}
  try { stopTurnTimer(); } catch (e) {}
  turnTimer = 0;
  turnStart = 0;
  turnPayload = null;
  turnLine1 = null;
  turnLine2 = null;
  turnRoute = null;
  turnSteps = [];
  meshTurnLevel = 0;
  pendingFacts = "";
  userStop = false;
  live = null;
  webBusy = false;
  busy = false;
  meAuto = null;
  buildAsk = null;
  try { paint(); } catch (e) {}
  return true;
}

/* A rejected optional/async stage must never strand the composer in busy state.
   Keep the error deliberately generic: provider and bridge internals belong in diagnostics, not the chat transcript. */
function recoverTurnFailure(error, room, attachments, userSaved) {
  if (Array.isArray(attachments) && attachments.length && !userSaved) {
    try {
      const restored = [], seen = new Set();
      attachments.concat(pendingAtt || []).forEach(function (a) {
        if (a && !seen.has(a.id)) { restored.push(a); seen.add(a.id); }
      });
      pendingAtt = restored;   /* original send order first; files added while stopping follow */
    } catch (e) {}
  }
  try {
    if (userSaved && room && Array.isArray(room.messages)) {
      const last = room.messages[room.messages.length - 1];
      if (!last || last.role !== "assistant" || last.tool) {
        room.messages.push({ role: "assistant", content: "This turn could not finish. Please try again.", ts: Date.now(), seat: "Meridian" });
      }
      room.updated = Date.now();
      try { saveChats(chats); } catch (e) {}
    } else if (!userSaved) {
      try { toast("Couldn't prepare this message. Your draft and attachments are ready to retry."); } catch (e) {}
    }
  } catch (e) {}
  try {
    const phone = MeridianPage.need("chat.phonepage");
    if (phone && typeof phone.guardStop === "function") phone.guardStop();
  } catch (e) {}
  try { stopTurnTimer(); } catch (e) {}
  turnTimer = 0;
  turnStart = 0;
  turnPayload = null;
  turnLine1 = null;
  turnLine2 = null;
  turnRoute = null;
  turnSteps = [];
  meshTurnLevel = 0;
  pendingFacts = "";
  userStop = false;
  live = null;
  webBusy = false;
  busy = false;
  meAuto = null;
  buildAsk = null;
  try { paint(); } catch (e) {}
}

/* ---------- send ---------- */
async function sendMessage() {
  let mediaRoom = null, turnAttachments = [], turnUserSaved = false, turnStarted = false;
  try {
  if (busy) return;
  if (attBusy) { toast("Wait until the attachment is ready, then send again."); return; }
  /* No selected model is valid: the model-free Concierge/card path below still answers without activating a provider. */
  if (X.choice === "local" && !meshUsable().length) { toast("Add a model first (Local models)."); xsheet = "mesh"; paint(); return; }
  if (listening) stopVoice();
  if (!view.id || !chats.some(function (x) { return x.id === view.id; })) {
    const c0 = { id: uid(), title: "New chat", updated: Date.now(), messages: [], seat: cfg.activeSeat, project: X.activeProject || "" };
    chats.unshift(c0); view = { name: "room", id: c0.id };
  }
  const c = curChat(); if (!c) return;
  mediaRoom = c;
  const text = (draft || "").trim();
  if (!text && !pendingAtt.length) return;
  const runTaint = meFromRun && typeof mePendingTaint === "string" ? mePendingTaint : "";
  if (!meFromRun) { meChain = 0; meTainted = false; } meFromRun = false; if (typeof mePendingTaint !== "undefined") mePendingTaint = "";
  curRole = turnRole(text);
  const blocked = contentBlocked(text);
  const att = pendingAtt.slice(); pendingAtt = []; turnAttachments = att;
  busy = true; turnStarted = true; userStop = false; live = null; paint();
  // Project files ride along with every message in that project.
  const p = proj();
  const projFiles = p ? (p.files || []).map(function (fid) { return X.files.find(function (f) { return f.id === fid; }); }).filter(Boolean) : [];
  const images = [], texts = [], imageNames = [];
  for (const a of att.concat(projFiles.filter(function (f) { return !att.some(function (x) { return x.id === f.id; }); }))) {
    const body = await fget(a.id);
    if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
    if (!body) continue;
    if (a.kind === "image") { images.push(body); imageNames.push(a.name || "photo.jpg"); }
    else texts.push(body);
  }
  const drawing = !blocked && mediaDrawAsk(text, images.length > 0);
  if (!blocked && !drawing && diagramAsk(text)) openAskedDiagram(text);
  if ((images.length || drawing) && !blocked) {
    live = { id: "", text: "", status: drawing ? "Media is drawing." : "Opening the picture.", seat: seatName(cfg.activeSeat) };
    busy = true; paint();
    try { await chatMedia(text, images, imageNames, drawing); }
    catch (e) { pendingFacts = (pendingFacts ? pendingFacts + "\n" : "") + "Media did not finish: " + (e && e.message ? e.message : e); }
    if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
  }
  turnPayload = { images: images, text: (pendingFacts ? pendingFacts + (texts.length ? "\n\n" : "") : "") + (texts.length ? "Attached files:\n" + texts.join("\n\n").slice(0, 400000) : "") };
  pendingFacts = "";
  draft = ""; busy = true; userStop = false; turnRoute = null;
  const shownLabel = xShown; xShown = null;
  const forceModel = xForceModel; xForceModel = false;
  /* 3.0.00: the previous answer's route was not corrected before this message: it counts as half a confirmation.
     A knowledge answer the owner moved on from was enough (1); the same question asked again was not (0). */
  if (window.ChatMind) { for (let j = c.messages.length - 1; j >= 0; j--) { const pm = c.messages[j]; if (pm.role !== "assistant") continue; if (pm.route && !pm.route.settled) { ChatMind.settled(pm.route); pm.route.settled = true; }
    if (pm.kanswer && !pm.kanswerDone) { const q = c.messages[j - 1]; ChatMind.knowledgeResult(pm.kanswer, q && ChatMind.sameQuestion(q.content, text) ? 0 : 1); pm.kanswerDone = true; }
    break; } }
  const turnHasFiles = !!(att.length || projFiles.length || images.length || texts.length);
  const userMsg = { role: "user", content: text || "(see attachments)", shown: shownLabel || text, tool: !!shownLabel, ts: Date.now(), att: att.map(function (a) { return { name: a.name, size: a.size, kind: a.kind, count: a.count, thumb: a.thumb }; }) };
  if (turnHasFiles || runTaint === "file") { userMsg.fromFile = true; c.untrusted = true; }
  if (runTaint === "fetch") { userMsg.fromFetch = true; c.untrusted = true; }
  c.messages.push(userMsg);
  turnUserSaved = true;
  if (c.messages.length === 1 && !c.named) c.title = (text || att.map(function (a) { return a.name; }).join(", ")).slice(0, 40);
  c.updated = Date.now(); saveChats(chats); paint();
  if (blocked) {
    live = null; c.messages.push({ role: "assistant", content: blocked, ts: Date.now(), seat: seatName(cfg.activeSeat) });
    c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; paint(); return;
  }
  /* 3.0.00 the Concierge: a question this phone already has a tested answer for is answered from Core's knowledge and no
     model loads (cognitive.js decides and learns when that is enough; "Ask a model" under the answer overrides it) */
  const ka = !shownLabel && !forceModel && !att.length && !projFiles.length && window.ChatMind && ChatMind.answerFromKnowledge ? ChatMind.answerFromKnowledge(text) : null;
  if (ka) {
    live = null; c.messages.push({ role: "assistant", content: ka.text, ts: Date.now(), seat: "Concierge · no model", route: ka.route, mind: ka.used, kanswer: ka.key });
    c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; paint(); return;
  }
  /* Model-independent path: no model selected means never block behind the model picker. Use a card-only response,
     and make clear when attached files/images cannot be interpreted without inference. Online BYOK is not activated implicitly. */
  if (!X.choice && !forceModel && !shownLabel) {
    const why = att.length || projFiles.length ? "No model is selected. Meridian can still use its knowledge cards, but attached files/images cannot be interpreted without a model." : "No model is selected; Meridian is continuing in model-free mode.";
    const cardOnly = await rescueCard(text, why);
    live = null; c.messages.push({ role: "assistant", content: cardOnly, ts: Date.now(), seat: "Knowledge · model-free" });
    c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; paint(); return;
  }
  let queue = seatsForTurn();
  let meshPick = null, startFail = [], rescueNote = "";
  if (X.mesh && X.mesh.on && !shownLabel) meshPick = meshRoute(text, images.length > 0, texts.length > 0, 0);
  else if (X.mesh && X.mesh.on) { const lm = meshModels().find(function (m) { return m.id === X.mesh.loaded; }); if (lm) meshPick = { m: lm, why: "same model", need: 0 }; else meshPick = meshRoute(text, false, false, 0); }
  meshTurnLevel = meshPick ? (meshPick.need || meshLevel(meshPick.m)) : 0;
  /* line 2 for a hard turn (line2For): started when it is not up yet, else the turn stays on line 1 */
  turnLine2 = null; turnLine1 = null;
  if (meshPick && !shownLabel) {
    const l2 = line2For(meshPick, text, images.length > 0, texts.length > 0);
    if (l2) {
      let up = pipeState().up.helper === l2.id;
      if (!up) { live = { id: "", text: "", status: "Starting line 2 (" + l2.name + ") for this harder question…", seat: l2.name }; turnStart = turnStart || Date.now(); paint(); const rs = await roleStart("helper"); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; up = !!(rs && rs.ok) && pipeState().up.helper === l2.id; if (!up) toast("Line 2 did not start, line 1 answers: " + String((rs && rs.msg) || "").slice(0, 100)); }
      if (up) { turnLine1 = meshPick; turnLine2 = l2; meshPick = { m: l2, why: "line 2 · " + (paramsOf(l2) > paramsOf(turnLine1.m) ? (jobName(meshNeed(text, false, texts.length > 0)) || "harder").toLowerCase() : "quick"), need: meshNeed(text, false, texts.length > 0) }; meshTurnLevel = meshPick.need; }
    }
  }
  if (meshPick) {
    const base = (cfg.seats || []).find(function (x) { return x.id === "localqwen"; }) || { id: "localqwen", name: "Local" };
    const ms = Object.assign({}, base, { id: "localqwen", name: meshPick.m.name, mode: "online", provider: "custom", model: "local" });
    if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || "")) { cfg.baseUrl = "http://127.0.0.1:" + MAIN_PORT + "/v1"; try { saveCfg(cfg); } catch (e) {} }
    queue = [ms].concat(queue.filter(function (x) { return x.stay && x.id !== "localqwen" && x.provider !== "custom" && x.mode !== "local"; }));
    try { if (!MeridianPhone.hasProviderKey("custom")) MeridianPhone.saveProviderKey("custom", "local"); } catch (e) {}
    const tried = [];
    while (meshPick && !turnLine2 && (X.mesh.loaded !== meshPick.m.id || meshPick.m.dirty)) {
      live = { id: "", text: "", status: (tried.length ? tried.map(meshName).join(" → ") + " → " : "") + "Loading " + meshPick.m.name + "…", seat: meshPick.m.name }; turnStart = turnStart || Date.now(); paint();
      const lr0 = await meshLoad(meshPick.m);
      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
      if (lr0.ok) { meshPick.lr = lr0; break; }
      tried.push(meshPick.m.id);
      /* 2.4.5: a model that does not start hands over to the next bigger one */
      const up = lr0.missing ? null : meshNext(meshPick.m, tried);
      const alt = lr0.missing ? meshRoute(text, images.length > 0, texts.length > 0, 0, tried) : up ? { m: up, why: meshPick.why, need: meshPick.need } : null;
      if (!alt) { meshPick.lr = lr0; break; }
      if (!lr0.missing) startFail.push(meshPick.m.name);
      meshPick = alt; meshTurnLevel = meshLevel(alt.m); ms.name = alt.m.name;
    }
    if (meshPick && meshPick.lr && !meshPick.lr.ok) {
      const lr = meshPick.lr;
      const os0 = X.online ? rescueSeat() : null, why0 = (startFail.length ? startFail.join(" and ") + " did not start. " : "") + String(lr.msg).split("\n")[0];
      if (!lr.ok) rescueLog(meshPick.m.name, why0, os0 ? "online " + os0.name : "card");
      if (!lr.ok && os0) { meshPick = null; queue = [os0]; rescueNote = why0; }
      else if (!lr.ok) { live = null; c.messages.push({ role: "assistant", content: await rescueCard(text, (startFail.length ? startFail.join(" and ") + " did not start. " : "") + lr.msg), ts: Date.now(), seat: meshPick.m.name, mesh: "Mesh · " + meshPick.why }); c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; stopTurnTimer(); turnStart = 0; paint(); return; }
    }
  }
  /* 3.0.00 Core · Translator: a local model speaks English. With the Translator on and its pack on the phone, a Croatian
     message goes to the model in English and the answer comes back in Croatian; the original stays one tap away. If the
     translation fails, the model gets the message as written. */
  let langFrom = "", askText = text;
  if (meshPick && !shownLabel && text && window.MeridianLang && MeridianLang.ready()) {
    live = { id: "", text: "", status: "Translating for the model…", seat: meshPick.m.name }; paint();
    const fm = await MeridianLang.forModel(text);
    if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
    const um = c.messages[c.messages.length - 1];
    if (fm.ok && fm.from && fm.from !== "en" && um && um.role === "user") { um.en = fm.text; langFrom = fm.from; askText = fm.text; }
  }
  let ctx = { text: "", used: [], sources: [] };
  if (!shownLabel) { try { ctx = await gatherContext(askText, meshPick && meshPick.m ? paramsOf(meshPick.m) : 0, att.length > 0, !!(meshPick && smallModel(meshPick.m)), !!meshPick); } catch (e) {} }
  if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
  /* 3.0.00 the route decides per request whether the model may think (turnThinks) */
  turnRoute = ctx.route || null;
  if (ctx.text) turnPayload.text = ctx.text + (turnPayload.text ? "\n\n" + turnPayload.text : "");
  /* 3.0.00 the reply's language, said per turn: a small model drifted into Croatian on an English message (Croatian cards,
     memory or adapter data in its material). The model got the message in English when the Translator ran (langFrom), so
     it answers in English and the Translator brings it back. */
  if (meshPick && !shownLabel && text) {
    const rl = langFrom ? "en" : replyLang(text);
    turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + (rl === "hr" ? "[Reply in Croatian: the user wrote in Croatian.]" : "[Reply in English: the user wrote in English.]");
  }
  /* 2.4.5: without web results the first model may ask for one search with a NEED_WEB line */
  let needOk = !shownLabel && !ctx.web && X.web !== "off" && !smallTalk(text) && webMayLeave(!!meshPick, text) && vpnOk();
  if (needOk) turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + NEED_HINT;
  const escHint = "[If this needs knowledge or reasoning you do not have, reply with only the word ESCALATE.]";
  if (meshPick && meshTune().auto && !X.mesh.lock && meshNext(meshPick.m) && !ctx.small) turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + escHint;
  /* Heat Guard (Phone page): while a local model answers, Core's readings are checked every 5 s; at a limit the model
     pauses (or stops, with Safeguard off) and resumes once every reading is at or below Safeguard. */
  let heat = null;
  if (meshPick && MeridianPage.need("chat.phonepage")) MeridianPage.need("chat.phonepage").guardStart(function (info) { heat = info; if (live && live.id) cancelTurn(live.id); }, function (msg) { if (live) { live.status = msg; paint(); } });
  let failed = false;
  /* one answer from a seat; an error comes back as text with failed = true; repeated rules are taken out */
  let dead = false;
  const toolRan = {};
  let toolMiss = false;
  let toolCap = false;
  const ask = async function (s2) {
    try {
      const t = await agentTurn(c.messages, s2); failed = false;
      if (!meshPick) return t;
      const cur = meshModels().find(function (m) { return m.id === X.mesh.loaded; });
      learnOverhead(cur, t);
      return stripEcho(t, lastBrief);
    } catch (e) { failed = true; return s2.name + ": " + (e.message || e); }
  };
  for (let i = 0; i < queue.length; i++) {
    let seat = queue[i]; let reply;
    if (userStop && i > 0) break;   /* the owner stopped the turn: the other seats do not answer */
    reply = await ask(seat);
    /* Stop or heat ends the turn. A later step must not ask again, and the stop is not a lesson or a command. */
    const halt = function () {
      if (userStop) { reply = "Stopped by you."; failed = false; return true; }
      if (heat) { reply = "Stopped: " + heat.what + " at " + Math.round(heat.t) + " °C (Heat Guard limit " + heat.lim + " °C). Let the phone cool down, then ask again."; failed = false; return true; }
      return false;
    };
    halt();
    if (meshPick && i === 0 && failed && /Failed to connect|ECONNREFUSED|Connection refused/i.test(String(reply))) {
      watchSay(meshPick.m.name + " stopped answering (Android may have closed it); starting it again", "warn");
      live = { id: "", text: "", status: "Starting " + meshPick.m.name + "…", seat: meshPick.m.name }; paint();
      const lr = await meshLoad(meshPick.m);
      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
      if (lr.ok) { reply = await ask(seat); } else { reply = lr.msg; failed = false; dead = true; }
    }
    const path = [meshPick ? meshPick.m.name : ""], notes = [];
    if (i === 0 && startFail.length) notes.push(startFail.join(" and ") + " did not start");
    /* 2.4.5: an error from llama-server is not shown raw. A chat template that refuses the system message gets the rules
       in the first user message (once per model); a context error or another error steps up to the next bigger model. */
    let grown = false;
    for (let tries = 0; meshPick && i === 0 && failed && !heat && tries < 4; tries++) {
      const m0 = meshPick.m, er = String(reply);
      if (TPL_RX.test(er) && !m0.sysInUser) { m0.sysInUser = true; saveX(); reply = await ask(seat); continue; }
      const cx = ctxErr(er);
      if (cx) {
        if (cx.nctx) m0.nctx = cx.nctx;
        if (cx.prompt && lastFit && lastFit.model === m0.id) { m0.lastPrompt = { tokens: cx.prompt, est: lastFit.est, at: Date.now(), exact: true }; noteOverhead(m0, cx.prompt - lastFit.est); }
        saveX();
      }
      if (X.mesh.lock === m0.id) {
        const tu0 = meshTuneFor(m0), cap = Math.min(131072, (m0.meta && m0.meta.trainCtx) || 32768), have = cx && cx.nctx ? cx.nctx : tu0.ctx;
        const want = cx ? Math.ceil(Math.min(cap, Math.max(have * 2, (cx.prompt || 0) * 1.5)) / 1024) * 1024 : 0;
        if (cx && !grown && want > have) {
          grown = true; m0.tune = Object.assign({}, m0.tune || {}, { ctx: want }); saveX();
          live = { id: "", text: "", status: m0.name + " · context " + have + " → " + want + " · reloading…", seat: m0.name }; paint();
          const lr = await meshLoad(m0);
          if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
          if (lr.ok) { notes.push(m0.name + "'s context was raised to " + want + " tokens"); reply = await ask(seat); continue; }
        }
        reply = cx ? m0.name + "'s context (" + have + " tokens) is too small for this message" + (want > have ? "" : " and cannot grow further") + ". Lower it in Tweaks or start a new chat; Chat stays on the model you chose."
          : m0.name + " could not answer: " + errShort(er) + ".";
        failed = false; dead = true; break;
      }
      const why = cx ? m0.name + "'s context was too small" + (cx.nctx ? " (" + cx.nctx + " tokens)" : "") : m0.name + " could not answer (" + errShort(er) + ")";
      let nx = meshNext(m0);
      if (!nx) {
        reply = cx ? m0.name + "'s context" + (cx.nctx ? " (" + cx.nctx + " tokens)" : "") + " is too small for this message. Raise Context in Tweaks, or add a bigger model."
          : m0.name + " could not answer: " + errShort(er) + ".";
        failed = false; dead = true; break;
      }
      live = { id: "", text: "", status: path.concat([nx.name]).join(" → ") + " · loading…", seat: nx.name }; paint();
      let lr = await meshLoad(nx);
      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
      while (!lr.ok && lr.missing) { const n2 = meshNext(nx); if (!n2) break; nx = n2; lr = await meshLoad(nx); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; }
      if (!lr.ok) { reply = why + ". " + String(lr.msg).split("\n")[0]; failed = false; dead = true; break; }
      notes.push(why); path.push(nx.name);
      meshPick = { m: nx, why: meshPick.why.split(" · ")[0] + " · " + path.join(" → "), need: meshPick.need };
      meshTurnLevel = meshLevel(nx);
      seat = Object.assign({}, seat, { name: nx.name });
      reply = await ask(seat);
      if (halt()) break;
    }
    /* 3.0.00 the last step of the chain: no local model could answer. An online seat with a key answers (said so above
       the answer); without one, the closest card from the library comes with the reason. The turn never ends empty. */
    if (dead && i === 0 && !heat && !userStop) {
      const os = X.online ? rescueSeat() : null;
      rescueLog(meshPick ? meshPick.m.name : "", reply, os ? "online " + os.name : "card");
      if (os) {
        live = { id: "", text: "", status: "Local models could not answer · asking " + os.name + " online…", seat: os.name }; paint();
        const why0 = String(reply).split("\n")[0]; meshPick = null; seat = os;
        const t = await ask(os);
        reply = failed ? why0 + "\n\n" + await rescueCard(askText, os.name + " could not answer either: " + String(t).split("\n")[0]) : "_" + why0 + " · answered online by " + os.name + "._\n\n" + t;
        failed = false;
      } else reply = await rescueCard(askText, String(reply));
    }
    if (rescueNote && i === 0) { reply = "_" + rescueNote + " · answered online by " + seat.name + "._\n\n" + reply; rescueNote = ""; }
    /* NEED_WEB: one search and one retry, never more; the other seats do not get the hint.
       Stop or heat during the search does not start another answer. */
    if (i === 0 && needOk && !halt()) {
      needOk = false;
      turnPayload.text = String(turnPayload.text || "").replace("\n\n" + NEED_HINT, "").replace(NEED_HINT, "");
      const nm = String(reply).match(NEED_RX);
      if (nm) {
        const q = nm[1].replace(/[<>*`]/g, "").trim().slice(0, 200);
        live = { id: "", text: "", status: "Searching the web: " + q, seat: seat.name }; webBusy = true; paint();
        await new Promise(function (r) { setTimeout(r, 40); });
        if (!halt()) {
          const wb = await webBlock(q, !!ctx.noCard);
          webBusy = false;
          if (halt()) { /* stopped while the search ran */ }
          else if (wb.text) {
            turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + wb.text;
            ctx.sources = wb.sources; ctx.web = true; ctx.untrusted = true; ctx.fromFetch = true; ctx.query = q; ctx.engine = wb.engine;
            reply = await ask(seat);
            halt();
          } else reply = String(reply).replace(NEED_ALL, "").trim() || ("Web search found nothing for \"" + q + "\" (" + wb.engine + ": " + String(wb.err).slice(0, 80) + ").");
        } else webBusy = false;
      }
    }
    /* 3.0.00 the small line 2 took an easy turn and was not sure: the big line 1 answers it (it is already loaded in its primary seat) */
    if (turnLine2 && turnLine1 && i === 0 && !heat && !failed && !userStop && paramsOf(turnLine2) < paramsOf(turnLine1.m) && meshWeak(reply, meshPick.need)) {
      const small = turnLine2; turnLine2 = null; path.push(turnLine1.m.name);
      notes.push(small.name + " was not sure, so line 1 answered");
      meshPick = { m: turnLine1.m, why: "line 2 not sure → line 1", need: meshPick.need }; seat = Object.assign({}, seat, { name: turnLine1.m.name });
      live = { id: "", text: "", status: path.join(" → ") + " · answering…", seat: turnLine1.m.name }; paint();
      let ready = X.mesh.loaded === turnLine1.m.id;
      if (!ready) { live.status = "Loading " + turnLine1.m.name + "…"; paint(); const lr = await meshLoad(turnLine1.m); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; ready = !!(lr && lr.ok); }
      if (ready) { reply = await ask(seat); halt(); }
    }
    /* 3.0.00 line 1 was not sure (meshWeak: "I don't know", empty, too short for a hard question): line 2 answers, on its own
       server, no model swapped. This works with an answerer picked (locked), where the hops below never run. */
    if (meshPick && i === 0 && !heat && !failed && !userStop && !turnLine2 && meshWeak(reply, meshPick.need)) {
      const l2 = roleModel("helper");
      if (l2 && !l2.missing && l2.id !== meshPick.m.id && paramsOf(l2) > paramsOf(meshPick.m)) {
        let up = pipeState().up.helper === l2.id;
        if (!up) { live = { id: "", text: "", status: meshPick.m.name + " was not sure · starting line 2 (" + l2.name + ")…", seat: l2.name }; paint(); const rs = await roleStart("helper"); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; up = !!(rs && rs.ok) && pipeState().up.helper === l2.id; }
        if (up) {
          turnLine2 = l2; path.push(l2.name);
          notes.push(meshPick.m.name + " was not sure, so line 2 answered");
          meshPick = { m: l2, why: meshPick.why.split(" · ")[0] + " · line 1 not sure → line 2", need: meshPick.need }; meshTurnLevel = meshPick.need || meshLevel(l2);
          seat = Object.assign({}, seat, { name: l2.name });
          live = { id: "", text: "", status: path.join(" → ") + " · answering…", seat: l2.name }; paint();
          reply = await ask(seat);
          halt();
        }
      }
    }
    /* Too hard for this model: load the next stronger one and ask again (at most twice). */
    let hops = 0;
    while (meshPick && i === 0 && !heat && !failed && !userStop && meshTune().auto && !X.mesh.lock && hops < 3 && meshWeak(reply, meshPick.need)) {
      let nx = meshNext(meshPick.m); if (!nx) break;
      hops++;
      live = { id: "", text: "", status: path.concat([nx.name]).join(" → ") + " · loading…", seat: nx.name }; paint();
      let lr = await meshLoad(nx);
      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
      while (!lr.ok && lr.missing) { const n2 = meshNext(nx); if (!n2) break; nx = n2; live.status = path.concat([nx.name]).join(" → ") + " · loading…"; paint(); lr = await meshLoad(nx); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; }
      if (!lr.ok) { notes.push(nx.name + " did not start"); break; }
      path.push(nx.name);
      meshPick = { m: nx, why: meshPick.why.split(" · ")[0] + " · " + path.join(" → "), need: meshPick.need };
      meshTurnLevel = meshLevel(nx);
      if (!meshNext(nx) && turnPayload && turnPayload.text) turnPayload.text = turnPayload.text.replace(escHint, "");
      seat = Object.assign({}, seat, { name: nx.name });
      reply = await ask(seat);
      if (halt()) break;
    }
    if (meshPick && i === 0) reply = String(reply).replace(/^[^\S\n]*ESCALATE[^\S\n]*$/m, "").trim() || "(no answer)";
    reply = String(reply).replace(NEED_ALL, "").replace(/^\n+|\s+$/g, ""); if (!reply.trim()) reply = "(no answer)";
    /* 3.0.00 Chat checks the model's arithmetic: the calculator's exact result was in the material; an answer that does not
       contain it got the sum wrong (or skipped it), so the exact result is put under it, said plainly */
    reply = calcCheck(reply, ctx);
    if (i === 0 && !failed && !userStop && !heat) { try { const formatted = await formatSmallRole(text, reply); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; if (formatted) reply = formatted; } catch (e) {} }
    /* A safe Me-mode command runs through the one Termux job and its output comes back into this same turn.
       The model may ask for another safe command after it sees that output. Three commands is the limit for the turn
       (the same cap as one reply). A command that needs a tap is left in the answer. It is not run, and the model
       does not get a result for it. Past the limit, a further command stays in the answer for a tap. */
    const turnUntrusted = !!(turnHasFiles || runTaint || (ctx && (ctx.web || ctx.untrusted || ctx.fromFetch || ctx.fromFile)) || (typeof chatHasUntrusted === "function" && chatHasUntrusted(c)));
    let loopTainted = "";
    if (i === 0 && !failed && !userStop && !heat && X.me && !turnUntrusted && typeof safeTermux === "function" && typeof toolExec === "function") {
      let rounds = 0;
      while (rounds < 3 && !userStop && !heat && !failed) {
        const cmds = safeTermux(reply).filter(function (c) { return !toolRan[c]; });
        const room = 3 - Object.keys(toolRan).length;
        if (!cmds.length || room <= 0) { if (room <= 0 && cmds.length) toolCap = true; break; }
        const batch = cmds.slice(0, room);
        const lines = [];
        let halted = false;
        for (let k = 0; k < batch.length; k++) {
          if (userStop || heat) { halted = true; break; }
          live = { id: "", text: "", status: "Running " + batch[k].split("\n")[0].slice(0, 80), seat: seat.name }; paint();
          const ran = await toolExec(batch[k], function () { return !!(userStop || heat); });
          if (!ran || ran.stopped || userStop || heat) { halted = true; break; }
          if (!ran.started) { notes.push(ran.why || "Termux did not take the job"); lines.push(batch[k] + " did not run: " + (ran.why || "Termux did not take the job")); break; }
          toolRan[batch[k]] = 1;
          lines.push("Output of `" + batch[k] + "` (exit " + ran.code + "):\n```\n" + (ran.out || "") + "\n```");
          const tk = typeof meCmdTaint === "function" ? meCmdTaint(batch[k]) : "";
          if (tk) { loopTainted = tk; meTainted = true; c.untrusted = true; break; }
        }
        if (halted || userStop || heat) {
          if (lines.length) { reply = lines.join("\n\n") + "\n\n" + (userStop ? "Stopped by you." : ("Stopped: " + (heat && heat.what || "heat"))); failed = false; }
          else halt();
          break;
        }
        if (!(lines.length && toolRan[batch[0]])) { if (lines.length) { reply = reply + "\n\n" + lines.join("\n\n"); toolMiss = true; } break; }
        c.messages.push({ role: "assistant", content: reply, tool: true, ts: Date.now(), seat: seat.name });
        const toolMsg = { role: "user", content: lines.join("\n\n") + "\nContinue with this output. Do not repeat a command that already returned.", tool: true, shown: "Tool result", ts: Date.now() };
        if (loopTainted === "fetch") toolMsg.fromFetch = true;
        if (loopTainted === "file") toolMsg.fromFile = true;
        c.messages.push(toolMsg);
        turnPayload = { images: (turnPayload && turnPayload.images) || [], text: "" };
        live = { id: "", text: "", status: "Reading the command's output…", seat: seat.name }; paint();
        reply = await ask(seat);
        rounds++;
        if (halt() || loopTainted) break;
      }
      if (!loopTainted && !toolCap && Object.keys(toolRan).length >= 3 && safeTermux(reply).some(function (c) { return !toolRan[c]; })) toolCap = true;
      if (toolCap && !userStop && !heat) reply = String(reply).replace(/\s+$/, "") + "\n\n_Three commands already ran in this turn. Anything still in a command block waits for a tap._";
    }
    live = null;
    const outBlock = contentBlocked(reply); if (outBlock) reply = outBlock;
    reply = String(reply).replace(new RegExp("^\\s*(" + (cfg.seats || []).map(function (x) { return String(x.name).replace(/[^\w ]/g, ""); }).filter(Boolean).join("|") + "):\\s*(?=\\S)"), "");
    if (/No local model yet/i.test(reply)) reply = seat.name + ": no local model yet. Open the menu → Local models and add one.";
    const lessonFree = String(reply).replace(LESSON_RE, "").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\s+$/g, "");
    let shownReply = lessonFree || String(reply).replace(/^[^\S\n]*(?:[-*][^\S\n]*)?\**LESSON\b[^:\n]{0,24}:\s*/gmi, "").trim();
    /* 2026-11-12: LEARN_CARD → a learned card (ICM, never proven), OPEN_APP → an Open button under the answer (a tap opens it) */
    const lr = outBlock ? null : learnFromReply(shownReply, ctx, seat.name);
    if (lr && ((lr.open && lr.open.length) || (lr.saved && lr.saved.length))) shownReply = lr.clean || shownReply;
    /* 2026-11-13: RUN_COMMAND: <app>: <command> from the model → a Run button (the person taps and confirms); missing apps said plainly */
    let runCmds = [];
    if (!outBlock && MeridianPage.need("shell.roster")) { try { const pr = MeridianPage.need("shell.roster").proposals(shownReply); runCmds = pr.cmds; if (pr.cmds.length || pr.refused.length) shownReply = (pr.clean || shownReply) + (pr.refused.length ? "\n\n_" + "Not offered" + ": " + pr.refused.join("; ") + "._" : ""); } catch (e) {} }
    let enReply = null;
    if (langFrom && i === 0 && !failed && !outBlock && window.MeridianLang) {
      live = { id: "", text: "", status: "Translating the answer…", seat: seat.name }; paint();
      const fo = await MeridianLang.forOwner(shownReply, langFrom);
      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
      live = null;
      if (fo.ok) { enReply = shownReply; shownReply = fo.text; }
    }
    const trainReply = String(enReply || shownReply).slice(0, 6000);   /* the answer as the model wrote it, before the mesh note */
    if (meshPick && i === 0 && notes.length && !failed && !heat) shownReply = "_" + notes.join("; ") + "; " + meshPick.m.name + " answered._\n\n" + shownReply;
    const aMsg = { role: "assistant", content: shownReply, cmds: runCmds, open: lr ? lr.open.map(function (f) { return f.id; }) : [], learned: lr ? lr.saved.map(function (r) { return r.card.id; }) : [], ts: Date.now(), seat: seat.name, mesh: (meshPick && i === 0) ? "Mesh · " + meshPick.why : "", skills: i === 0 ? ctx.used : [], web: i === 0 ? ctx.sources : [], recipes: i === 0 ? (ctx.recipes || []) : [], route: i === 0 ? (ctx.route || null) : null, mind: i === 0 ? (ctx.mind || []) : [], examples: i === 0 ? (ctx.examples || []) : [], aurora: i === 0 ? (ctx.aurora || []) : [] };
    if (i === 0 && (ctx.web || ctx.fromFetch || loopTainted === "fetch")) { aMsg.fromFetch = true; c.untrusted = true; }
    if (i === 0 && (turnHasFiles || loopTainted === "file")) { aMsg.fromFile = true; c.untrusted = true; }
    if (i === 0 && (ctx.untrusted || turnUntrusted || loopTainted)) { aMsg.fromUntrusted = true; c.untrusted = true; }
    c.messages.push(aMsg);
    if (i === 0 && !failed && !userStop && !heat && !toolMiss) saveLessons(reply, text, (ctx.recipes || []).concat(ctx.used || []).filter(function (x) { return x !== "dictionary"; }));
    if (enReply) c.messages[c.messages.length - 1].en = enReply;
    /* M3 under the answer: llama.cpp's own speed when the phone answered ("offline"), or "online" for a cloud model */
    if (!failed) { const lm = c.messages[c.messages.length - 1], lres = window.__lastRes; lm.net = window.__turnLocal ? "offline" : "online"; if (window.__turnLocal && lres && Number(lres.tps) > 0) lm.tps = Math.round(Number(lres.tps) * 10) / 10; if (window.__turnLocal && lres && lres.chosen) lm.chosen = String(lres.chosen).slice(0, 200); }
    if (i === 0 && ctx.web && ctx.noCard && !outBlock && !failed && !userStop && !heat) saveWebCard(askText, enReply || shownReply, ctx, seat.name);
    c.updated = Date.now(); saveChats(chats); paint();
    if (i === 0 && !failed && !outBlock && !userStop && !heat && !turnUntrusted && !loopTainted) {
      const auto = meAutoCmd(enReply || shownReply, ctx, att.concat(projFiles));
      const key = auto && typeof auto === "object" ? auto.cmd : auto;
      const termuxAuto = typeof auto === "string" || (auto && auto.cmd && !auto.build && !/^write /.test(String(auto.label || "")));
      if (toolCap && termuxAuto) { /* the fence stays; Run is a tap, not another automatic command */ }
      else if (!(key && toolRan[key]) && !toolMiss) meAuto = auto;
    }
    /* without Me mode a ```build block is offered (the owner confirms); text from a page or a file never starts one */
    if (i === 0 && !failed && !outBlock && !userStop && !heat && !X.me && !turnUntrusted && !loopTainted && !(ctx && (ctx.web || ctx.untrusted)) && !(att && att.length)) buildAsk = buildJob(enReply || shownReply);
    if (i === 0 && !failed && !outBlock && !heat && !userStop && !toolMiss) trainLog({ t: Date.now(), role: curRole, model: meshPick ? meshPick.m.name : seat.name, prompt: String(askText).slice(0, 4000), reply: trainReply, outcome: (/^Output of `/.test(askText) || meAuto ? null : "unknown") });
    /* Teacher in the background: a local answer to the owner's own question (runs judge commands, so not those) */
    if (i === 0 && !failed && !outBlock && !heat && !userStop && !meAuto && !/^Output of `/.test(askText) && (meshPick || seat.mode === "local" || seat.id === "localqwen")) teacherBackground(curRole, String(askText).slice(0, 4000), trainReply);
  }
  if (MeridianPage.need("chat.phonepage")) MeridianPage.need("chat.phonepage").guardStop();
  turnPayload = null; stopTurnTimer(); turnStart = 0;
  busy = false; haptic(); paint();
  if (meAuto) { const m = meAuto; meAuto = null; if (++meChain <= 6) (m.build ? runBuild(m, true) : runTermux(m, true)); else { meLog(m.label || m, "stopped after 6 in a row"); toast("Me mode: 6 commands in a row, tap Run to go on"); } }
  else if (buildAsk) { const bq = buildAsk; buildAsk = null; runBuild(bq, false); }
  } catch (error) {
    recoverTurnFailure(error, mediaRoom, turnAttachments, turnUserSaved);
  } finally {
    if (turnStarted) {
      if (turnUserSaved && stampMedia(mediaRoom)) { mediaRoom.updated = Date.now(); saveChats(chats); paint(); }
      else if (!turnUserSaved) turnMedia = null;  /* never attach an unsent turn's media to the previous assistant answer */
    }
  }
}
/* a Run button under a reply: show what will run, wait for yes, then the same path as typing it */
async function runProposed(cmd) {
  if (busy) { toast("This reply is still running."); return; }
  let ok = false; try { ok = window.confirm("Send this?\n\n" + cmd); } catch (e) {}
  if (!ok) return;
  draft = cmd; await doSend();
}
async function doSend() {
  const text = (draft || "").trim();
  /* Port readiness: reuse the page's observed state (handed in by front/chat). Block and explain; do not dispatch a hanging turn. */
  try {
    const reasonFn = MeridianPage.need("chat.portblock");
    if (typeof reasonFn === "function") {
      const reason = reasonFn();
      if (reason) { toast(reason); return; }
    }
  } catch (e) { }
  /* 2026-11-13: family: apps / family: commands / core: status, and plain "not installed" / "not commandable yet" answers */
  const fam = (!busy && !pendingAtt.length && text && MeridianPage.need("shell.roster")) ? (function () { try { return MeridianPage.need("shell.roster").answer(text); } catch (e) { return null; } })() : null;
  if (fam) { sayHere(text, fam); return; }
  const cmd = (!busy && !pendingAtt.length) ? nullcloudCommand(text) : null;
  if (cmd && MeridianPage.need("shell.roster") && !MeridianPage.need("shell.roster").has("nullcloud")) { sayHere(text, "NullCloud is not installed on this phone, so nothing was sent."); return; }
  if (!cmd || !(window.MeridianData || window.MeridianBrain)) return sendMessage();
  brainSync();
  let r = "missing";
  if (window.MeridianData && MeridianData.available() === "1") {   /* NullCloud's cmd port in Core; NullCloud takes it when opened */
    try { r = MeridianBus.send("cmd.nullcloud", { kind: "note", from: "chat", url: cmd.url, text: cmd.url || text, subject: cmd.action ? "nullcloud:action=" + cmd.action : "nullcloud:from=chat", ts: Date.now() }).ok ? "sent" : "missing"; } catch (e) {}
  } else {
    try { r = String(MeridianBrain.openNullCloud(cmd.url, cmd.action ? "nullcloud:action=" + cmd.action : "nullcloud:from=chat")); } catch (e) {}
  }
  const c = curChat();
  if (c) {
    c.messages.push({ role: "user", content: text, shown: text, ts: Date.now() });
    c.messages.push({ role: "assistant", ts: Date.now(), seat: "Meridian", content: r === "sent"
      ? "Left for NullCloud" + (cmd.url ? ": " + cmd.url : "") + (cmd.action ? " → " + cmd.action : "") + ". NullCloud picks it up when you open it."
      : r === "ok"
      ? "Opening NullCloud" + (cmd.url ? " with " + cmd.url : "") + (cmd.action ? " → " + cmd.action : "") + ". It uses this chat's model, so nothing else loads."
      : "NullCloud is not installed on this phone." });
    c.updated = Date.now(); saveChats(chats);
  }
  draft = ""; paint();
}
/* the lower parts (agent/actions, agent/rescue) send and read the room's brief through the kit's slots */
chatSlot("send", doSend);
chatSlot("brief", roomBrief);
/* Aurora reads this from Core (chat/talk): the last turns of the open chat, as they were said. */
function publishChatTalk(list) {
  try {
    if (!window.MeridianData || String(MeridianData.available ? MeridianData.available() : "1") !== "1" || typeof MeridianData.put !== "function") return;
    const arr = list || (typeof chats !== "undefined" ? chats : []);
    let cur = null;
    if (typeof view !== "undefined" && view && view.id) cur = arr.filter(function (c) { return c && c.id === view.id; })[0] || null;
    if (!cur) arr.forEach(function (c) { if (c && (!cur || (c.updated || 0) >= (cur.updated || 0))) cur = c; });
    if (!cur || !cur.messages) return;
    const turns = [];
    cur.messages.forEach(function (m) {
      if (!m || (m.role !== "user" && m.role !== "assistant") || !m.content || m.tool) return;
      let t = String(m.content).replace(/<think>[\s\S]*?<\/think>/g, " ").replace(/\s+/g, " ").trim();
      if (!t || t.charAt(0) === "_") return;
      if (t.length > 800) t = t.slice(0, 799) + "…";
      turns.push({ r: m.role === "assistant" ? "chat" : "user", t: t });
    });
    MeridianData.put("chat", "talk", JSON.stringify({ at: Date.now(), turns: turns.slice(-12) }));
  } catch (e) {}
}
if (typeof saveChats === "function" && !saveChats._sharedTalk) {
  const saveChatsOnly = saveChats;
  saveChats = function (c) { saveChatsOnly(c); publishChatTalk(c); };
  saveChats._sharedTalk = true;
}
