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
/* 3.0.00 this turn's route (the Intelligence Router) and whether the owner pressed Stop */
let turnRoute = null;
/* the model this turn is with, as the Models engine said it (models.ready, models.better), or null */
let turnModel = null;
let curRole = "chat";
let lastBrief = "";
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
/* "draw a diagram of my project", "dijagram projekta": the folder that is open in the Coder */
function diagramProjectAsk(text) {
  const s = " " + foldAsk(text) + " ";
  return s.length < 90 && /\b(diagram|dijagram)\b/.test(s) && /\b(project|projekt[aeu]?|code ?base|repo)\b/.test(s);
}
function diagramAsk(text) {
  const s = " " + foldAsk(text) + " ";
  if (/\b(picture|image|photo|icon|logo|slik\w*|graphic|video|sound|krug|kvadrat)\b/.test(s)) return false;
  return diagramShapeAsk(text) || diagramRunAsk(text) || diagramProjectAsk(text);
}
async function openAskedDiagram(text) {
  const E = window.MeridianEngines;
  function add(line) { pendingFacts = (pendingFacts ? pendingFacts + "\n" : "") + line; }
  if (!E || typeof E.has !== "function" || !E.has("media", "diagram")) { add("The diagram is not on this page. Nothing was drawn."); return; }
  if (diagramProjectAsk(text)) {
    const r = await E.ask("media", "diagram", { project: "", show: true }, { from: "chat" });
    if (r.state === "done") add("The diagram of the project that is open in the Coder is on the page, read from its files now. What it shows:\n" + String(r.output.text || "").slice(0, 3000));
    else add("The project's diagram was not drawn: " + (r.why || "no answer") + ". Nothing was invented.");
    return;
  }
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
function familyLine(size) { try { return MeridianPage.need("shell.roster") ? MeridianPage.need("shell.roster").promptLine(size) : ""; } catch (e) { return ""; } }
/* is the message about this phone, its apps, or work to do on it? A small model that is told about apps and commands talks about
   them when it was asked why the sky is blue (S26, 28 December), so it hears of them only when the message does */
const ABOUT_PHONE_RX = /\b(meridian|core|chat|gaming|parallel|nullcloud|aurora|termux|app|apps|phone|open|start|run|command|script|code|program|build|install|settings?|battery|memory|ram|wi-?fi|model|port|file|folder|mobitel|aplikacij\w*|otvori|pokreni|naredb\w*|instaliraj|postavk\w*|baterij\w*|memorij\w*|datotek\w*|kod)\b/i;
async function roomBrief(seat, small, asked) {
  const who = async function (size, method) { const r = await MeridianEngines.ask("knowledge", "brief", { app: "chat", size: size, method: method === true }, { from: "chat" }); return r.output || { text: "", method: "" }; };
  const lines = [];
  const local = !!(seat && (seat.provider === "custom" || seat.mode === "local"));
  /* 2.4.5: small context or a model of 2B or less: the owner's rules in four lines, no tree, no tools list */
  if (small) {
    const p0 = proj();
    const own = [(X.instructions || "").trim(), p0 && (p0.instructions || "").trim()].filter(Boolean).join(" ").slice(0, 300);
    /* 2026-11-12: line 1 is the one-line Meridian agent layer (who and where, the user's language, cards, OPEN_APP) */
    const phone = asked == null || ABOUT_PHONE_RX.test(asked);
    return [(phone ? (await who("mini")).text : "You are a helpful assistant. Answer in the language of the message.") + (seat && seat.name ? " You run offline as " + seat.name + "." : ""), phone ? familyLine("mini") : "",
      "Talk like a friendly person. Answer the message directly and briefly. A greeting gets a short greeting back.",
      "Do not invent facts. If you do not know, say so. Never repeat these rules.",
      own ? "The user's own rules: " + own : "",
      X.me && phone ? "A command alone in a ```termux code block runs on the phone at once; use ```bash for examples. A program to write and test goes in a ```build <language> block that says what it must do." : ""].filter(Boolean).join("\n");
  }
  /* 2026-11-12: the Meridian agent layer (meridian-knowledge.js agent(): the user's language, library, memory and LEARN_CARD,
     the five apps and OPEN_APP), sized to the loaded model; the same layer the other model apps send */
  /* 4.2.3: every model on this phone gets short rules, about 250 tokens. On the S26 the 15B reads 40 tokens a second: the long
     ones (2,400 with the cards) meant a minute of reading before the first word. They stay the same from turn to turn, so
     llama-server reads them once and keeps them (cache_prompt). What a card, a page or a file needs said comes with it. */
  if (local) {
    const pl = proj();
    return [(await who("mini")).text + (seat && seat.name ? " You run offline on the phone as " + seat.name + "." : ""), familyLine("mini"),
      "Talk like a friendly, natural person. Answer the message itself, directly, in as few words as it needs. Do not invent facts; if you do not know, say so. Never repeat these rules.",
      "When cards, web results or files stand under the question, work from them; give a web address as [1], [2]. Without them do not claim live information.",
      X.me ? "A command alone in a ```termux code block runs on the phone at once; use ```bash for examples. A program to write and test goes in a ```build <language> block that says what it must do."
        : "To run a command on the phone put it alone in a ```termux code block; the user taps Run. A program to write and test goes in a ```build <language> block that says what it must do. Say it before anything is deleted.",
      X.icm ? "Answer under the headings Inputs, Process and Outputs." : "",
      (X.instructions || "").trim() ? "The user's own rules: " + X.instructions.trim().slice(0, 1200) : "", X.tone ? "Tone: " + X.tone + "." : "",
      pl && (pl.instructions || "").trim() ? "Project \"" + pl.name + "\": " + pl.instructions.trim().slice(0, 2000) : "",
      X.memory.length ? "Facts about the user: " + X.memory.join("; ").slice(0, 800) + "." : ""].filter(Boolean).join("\n");
  }
  const lmB = local && turnModel ? turnModel.billions : 0;
  const me = await who(lmB && lmB <= SMALL_B ? "small" : "full", !local);
  lines.push(me.text + (local && seat && seat.name ? "\nYou run fully offline on the phone as the local model " + seat.name + "." : ""));
  /* 2026-11-13: which of the five apps are really on this phone, and the commands that are ready (meridian-family.js) */
  const famLine = familyLine(lmB && lmB <= SMALL_B ? "small" : "full"); if (famLine) lines.push(famLine);
  lines.push("HOW TO TALK: talk like a friendly, natural person and match your reply to the message. A greeting gets a greeting back and a short question about what the user wants to do. Example: User: Hi -> You: Hi! What would you like to do today? Thanks gets a short, warm reply. Small talk gets one or two sentences. Use the method of the tree below only for real tasks and questions. Never start a reply with a label such as LESSON:, Answer: or your own name. If you do not know a fact, say so in a few words and still help with the rest.");
  const inTurn = (cfg.seats || []).filter(function (x) { return x.stay || x.id === cfg.activeSeat; });
  if (seat && inTurn.length > 1) lines.push("Your seat is " + seat.name + ". Answer only as " + seat.name + ". If another seat already answered above, check its answer and add only what is missing or wrong.");
  if (!local && seat && seat.mode !== "local") lines.push("You are the online seat. When web results or skill cards are attached, turn them into short step-by-step recipes the local models can follow.");
  /* 3.0.00: the long APEX method goes to online seats only; a local model reads it on every turn for nothing */
  if (me.method) lines.push(me.method);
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
/* a short side job for the helper or the judge seat, when its model runs already; "" when nobody answered in time */
async function sideAsk(seat, system, user, tokens, ms) {
  const r = await MeridianEngines.ask("models", "answer", { seat: seat, tokens: tokens, messages: [{ role: "system", content: system }, { role: "user", content: String(user || "").slice(0, ROLE_CALL_MAX_CHARS) }] }, { from: "chat", seconds: ms / 1000 });
  return r.output && r.output.ok ? r.output.content : "";
}
async function classifySmallRole(text) {
  if (smallTalk(text)) return null;
  /* a second opinion about the message's kind, from another server beside the one that answers. When both are the same, the owner only
     waits for it (S26, 28 December: 1.7 and 3.1 of the 4.3 and 11.2 seconds of two short answers); Chat's own rules decide then */
  if (turnModel && pipeState().up.helper === turnModel.id) return null;
  const raw = await sideAsk("helper", CLASSIFY_SYSTEM, text, 128, ROLE_CLASSIFY_TIMEOUT_MS);
  if (!raw) return null;
  try { const m = raw.match(/\{[\s\S]*\}/), v = m && JSON.parse(m[0]); if (!v || !/^(smalltalk|question|task|code|diagnose|creative|research)$/.test(v.intent) || typeof v.needs_card !== "boolean" || typeof v.needs_web !== "boolean" || !/^(none|steps|code|table|json)$/.test(v.format)) return null; return v; } catch (e) { return null; }
}
async function formatSmallRole(text, reply) {
  if (!EXPLICIT_FORMAT_RX.test(text) || contentBlocked(reply)) return null;
  const raw = await sideAsk("judge", FORMAT_SYSTEM, "User request: " + String(text).slice(0, 1200) + "\n\nResponse to reformat:\n" + String(reply || "").slice(0, ROLE_CALL_MAX_CHARS), 512, ROLE_FORMAT_TIMEOUT_MS);
  if (!raw || raw.length < 10 || raw.length > Math.max(ROLE_CALL_MAX_CHARS * 2, String(reply || "").length * 2) || /(?:I cannot|I can't|I am unable) (?:reformat|format)/i.test(raw)) return null;
  const blocks = function (v) { return (String(v || "").match(/```[\s\S]*?```/g) || []).map(function (x) { return x.replace(/\r/g, "").trim(); }); };
  const inlineCode = function (v) { return (String(v || "").match(/(?<!`)`[^`\n]+`(?!`)/g) || []).map(function (x) { return x.trim(); }); };
  if (JSON.stringify(blocks(reply)) !== JSON.stringify(blocks(raw)) || JSON.stringify(inlineCode(reply)) !== JSON.stringify(inlineCode(raw))) return null;
  if (/<tool_call>|LEARN_CARD|OPEN_APP|NEED_WEB:/i.test(raw)) return null;
  return raw;
}
let webOnce = false;   /* the owner's "search with the next message" (front/chat) */
const EVERYDAY = /^(about|after|again|also|answer\w*|because|before|being|between|both|brief\w*|could|describe|does|doing|each|english|every|example\w*|explain\w*|find|first|from|give|good|have|hello|help|here|into|just|know|like|line\w*|list|make|many|mean\w*|more|most|much|need|only|other|over|paragraph\w*|please|question\w*|short\w*|should|show|simple|some|sentence\w*|tell|than|that|their|them|then|there|these|they|thing\w*|this|those|three|today|under|very|want|what|when|where|which|while|with|word\w*|work\w*|would|write|your|kako|koji|koja|koje|zasto|zašto|molim|napisi|napiši|odgovori|objasni|recenic\w*|rečenic\w*|kratko|ukratko|daj|reci|jednom|dvije|mozes|možeš|treba\w*|samo|bilo|biti)$/i;
/* does any card name what the question is about: one of its own words, not an everyday one */
function cardsFit(text, cards) {
  const own = (String(text).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.+#-]{2,}/gu) || []).map(function (w) { return w.replace(/[.\-]+$/, ""); }).filter(function (w) { return w.length > 2 && (w.length > 3 || /\d|^(gpu|cpu|ram|adb|apk|git|ssh|sql|css|npu|sdk|vpn|dns)$/.test(w)) && !EVERYDAY.test(w); });
  return cards.some(function (c) { const t = (String(c.title || "") + " " + String(c.id || "")).toLowerCase(); return own.some(function (w) { return t.indexOf(w.length > 5 ? w.slice(0, -1) : w) >= 0; }); });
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
  /* tiny (2.4.5): a small context or a model of 2B or less gets one short card, no skill cards or recipes; 3.0.00: a model of
     8B or less is small (one card of at most 1800 characters) */
  const smallM = tiny || (Number(modelB) > 0 && Number(modelB) <= SMALL_B), plan = route ? route.plan : null;
  /* everything the library has for this message, in one ask: the Knowledge engine searches, orders by trust and fits it to the
     model. An error also brings the fixes the Sandbox proved for that very error. */
  const know = await MeridianEngines.ask("knowledge", "find", { q: text, modelB: modelB, room: tiny ? "tiny" : smallM ? "small" : "full", app: "chat", guide: true, own: true,
    notes: plan ? plan.mind : 0, docs: !!(plan && plan.docs), examples: tiny || smallM ? 1 : 2, slot: curRole, proven: route && (route.intent === "diagnose" || route.intent === "code") ? { error: { text: text }, max: tiny ? 1 : 2 } : undefined }, { from: "chat" });
  /* a plain question of the world gets no card that only shares its everyday words ("Answer in two sentences" brought the card
     "Ask a model (engine/answer)", 400 tokens of nothing to do with the sky) */
  if (local && know.output && know.output.cards && route && /^(question|creative|smalltalk)$/.test(route.intent) && !know.output.task && !cardsFit(text, know.output.cards)) know.output = Object.assign({}, know.output, { text: "", cards: [] });
  const K = know.output || { text: "", note: "", cards: [], task: false }, of = function (f) { return K.cards.filter(function (c) { return f.indexOf(c.from) >= 0; }); };
  if (K.text) parts.push(K.text);
  of(["proven", "library", "learned", "skill", "dictionary", "lesson", "tree"]).forEach(function (c) { used.push(c.id); });
  of(["recipe"]).forEach(function (c) { recipes.push(c.id); });
  const mind = of(["note"]).map(function (c) { return { id: c.id, title: c.title, trust: c.status }; }), examples = of(["examples"]).map(function (c) { return c.id; });
  const fromPage = K.cards.some(function (c) { return /^(web|nullcloud)/i.test(c.source); });   /* a text that once came from a page starts nothing by itself */
  /* a card = something that answers: proven or inbox, learned, a note of Core's or work that was verified here. Skill cards and
     method cards are guidance only: they go to the model, but the search still runs */
  const cards = K.cards.filter(function (c) { return c.status === "proven" || c.status === "inbox" || ["learned", "note", "examples", "recipe", "dictionary"].indexOf(c.from) >= 0; }).length;
  /* 3.0.10: Aurora, what this phone says now about the question (setup, Health, the phone, running tasks, the screen);
     read-only and current, so the model answers from facts, not guesses. Shown under the answer as "Aurora checked". */
  let aurora = [];
  try { const AU = window.MeridianAurora; if (AU && AU.facts) { const af = AU.facts(text); if (af.lines.length) { parts.push("What Aurora sees on this phone now (true now, read-only; use it, do not contradict it):\n" + af.lines.map(function (l) { return "- " + l; }).join("\n")); aurora = af.lines.map(function (l, k) { return { what: af.what[k], text: l }; }); } } } catch (e) { /* Aurora may be away: the question still goes */ }
  /* her recent turns, the same size she keeps (last 12, each as it was said). Live when she is on this page, else the copy she put in Core. */
  try {
    let talked = [];
    const AU2 = window.MeridianAurora;
    if (AU2 && AU2.talk) talked = AU2.talk() || [];
    if (!talked.length && window.MeridianData && MeridianData.get) {
      const saved = JSON.parse(MeridianData.get("aurora", "talk") || "null");
      if (saved && saved.turns) talked = saved.turns;
    }
    if (talked.length) {
      let block = talked.slice(-12).map(function (h) { return (h.r === "aurora" ? "Aurora" : "User") + ": " + String(h.t || "").replace(/\s+/g, " ").trim().slice(0, 800); }).join("\n");
      if (block.length > 7200) block = block.slice(block.length - 7200);
      parts.push("Recent talk with Aurora, the Meridian Intelligence assistant (the other side, the last turns as they were said, not a one-line summary; use it when this message continues that talk, and do not repeat it):\n" + block);
    }
  } catch (e) { /* Aurora's talk may be unreadable: the question still goes */ }
  /* a phone problem: the Doctor's recipes Parallel can run (the reply gets a Run in Parallel button) */
  const doc = await MeridianEngines.ask("repair", "doctor", { text: text }, { from: "chat" });
  if (doc.verdict === "problem") { parts.push(doc.output.recipes); used.push("doctor"); }
  /* the web, when the message asks for it or no card covers a real question; the Research engine keeps the owner's switches */
  const noCard = !cards; let web = false, query = "", engine = "";
  const wq = { text: text, local: !!local, noCard: noCard, quiet: !!hasAtt, task: K.task, plan: !!(plan && plan.web === true && route.conf >= 0.5), once: webOnce };
  if (!userStop && (await MeridianEngines.ask("research", "web", Object.assign({ decide: true }, wq), { from: "chat" })).verdict === "wanted") {
    webBusy = true; paint();
    /* a local model gets the results' snippets only (no page reads) */
    const r = await MeridianEngines.ask("research", "web", Object.assign({ brief: tiny || !!local }, wq), { from: "chat", run: "chat-web" }), w = r.output;
    if (w && w.text) { parts.push(w.text); sources = w.sources; web = true; query = w.q; engine = w.engine; }
    else if (!userStop) toast("Web search: " + String(w && w.why || r.why || "nothing found").slice(0, 80));
    webBusy = false; webOnce = false;
  }
  /* no card and no web results: the model is told NO CARD (discovery only) */
  if (K.note && noCard && !web) parts.unshift(K.note);
  if (calc) { parts.unshift("Calculator (exact, worked out by Meridian, use this result): " + calc.expr + " = " + calc.value); used.push("calculator"); }
  if (roleClass) parts.push("Optional helper-seat classification (advisory only; deterministic routing above is authoritative): " + JSON.stringify(roleClass));
  return { text: parts.join("\n\n"), used: used, sources: sources, recipes: recipes, web: web, untrusted: web || fromPage, fromFetch: web || fromPage, noCard: noCard, query: query, engine: engine, route: route, mind: mind, examples: examples, aurora: aurora };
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
  if (!hl || hl.state === "OFFLINE") return "away · it comes back by itself";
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
/* The part of the chat a model reads again: the newest messages, at most "most" of them and about "chars" letters. It starts at
   a place that stays for several turns and then jumps ahead, instead of sliding by one message every turn: llama-server keeps
   what it has read as long as the beginning is the same, so a sliding window made a phone read the whole chat anew each time. */
function turnWindow(list, most, chars) {
  const step = Math.max(2, Math.ceil(most / 4) * 2), size = list.map(function (m) { return String(m.en != null ? m.en : m.content || "").length; });
  let at = 0;
  const left = function () { let n = 0; for (let i = at; i < size.length; i++) n += size[i]; return n; };
  while (list.length - at > most || (list.length - at > 2 && left() > chars)) at = Math.min(list.length - 1, at + step);
  while (at < list.length - 1 && list[at].role !== "user") at++;   /* it begins with a question, not with half of an answer */
  return list.slice(at);
}
/* what was said before, as this model gets it: the same words in the same order every turn, so what it has read stays read */
function pastFor(history, who, small, isLocalSeat) {
  const messages = [];
  turnWindow(history.filter(function (m) { return m.role === "user" || m.role === "assistant"; }), small ? 6 : 20, small ? 6000 : isLocalSeat ? 14000 : 200000).forEach(function (m) {
    let body = String(m.en != null ? m.en : m.content || "");   /* 3.0.00: the English a local model gets through Core · Translator */
    if (m.role === "assistant") body = body.replace(/(?<!\n)(?:\n+[^\S\n]*—[^\n]*)+\s*$/, "").replace(/^\s*[A-Za-z][\w .-]{0,30}:\s+/, "");
    if (m.role === "assistant" && m.seat && who && m.seat !== who.name) messages.push({ role: "user", content: "[Earlier answer from the " + m.seat + " seat, for you to check]\n" + body });
    else messages.push({ role: m.role, content: body });
  });
  return messages;
}
/* The owner begins to type: the model he picked starts, and it reads the rules and the talk so far while he writes. On the S26
   that was 7 of the 11 seconds before the first word (28 December). Once in four minutes: until then the server still has it. */
let aheadAt = 0;
const AHEAD_MS = 240000;
async function turnAhead() {
  if (busy || !(X.mesh && X.mesh.on) || !X.choice || Date.now() - aheadAt < AHEAD_MS) return "";
  aheadAt = Date.now();
  const lead = await MeridianEngines.ask("models", "ready", { text: "", look: "soon" }, { from: "chat", run: "chat-ahead" });
  if (busy || lead.verdict !== "ready") return "";
  const M = lead.output.model, c = curChat(), base = (cfg.seats || []).find(function (x) { return x.id === "localqwen"; }) || { id: "localqwen" };
  const who = Object.assign({}, base, { id: "localqwen", name: M.name, mode: "online", provider: "custom", model: "local" });
  turnModel = M;
  const brief = await roomBrief(who, M.small, "");
  if (busy) return "";
  const messages = (brief ? [{ role: "system", content: brief }] : []).concat(pastFor(c ? c.messages : [], who, M.small, true), [{ role: "user", content: "Hi" }]);
  const r = await MeridianEngines.ask("models", "answer", { ahead: true, messages: messages, model: M, name: M.name, slot: lead.output.slot }, { from: "chat", run: "chat-ahead" });
  if (r.verdict !== "read") aheadAt = 0;
  return r.verdict;
}
async function startTurn(history, seat) {
  turnSteps = []; turnStart = Date.now(); stopTurnTimer(); turnTimer = window.MeridianClock.every(1, tickTimer, { name: "agent.turn" });   /* the answer's clock: only while on screen */
  let who = seat || activeSeat();
  if (who && (who.id === "localqwen" || who.mode === "local")) who = Object.assign({}, who, { mode: "online", provider: "custom", model: who.model || "local" });   /* local = the Termux mesh */
  const mode = (who && who.mode) || cfg.mode || "online";
  const provider = (who && who.provider) || cfg.provider || "openrouter";
  const isLocalSeat = !!(who && (who.provider === "custom" || who.mode === "local"));
  const small = isLocalSeat && !!turnModel && turnModel.small;
  const messages = pastFor(history, who, small, isLocalSeat);
  if (isLocalSeat) aheadAt = Date.now();
  const lastAsk = history.filter(function (m) { return m.role === "user"; }).slice(-1)[0];
  const brief = await roomBrief(who, small, lastAsk ? String(lastAsk.en != null ? lastAsk.en : lastAsk.content || "") : "");
  lastBrief = brief + (small ? "\n" + await roomBrief(who, false) : "");   /* echo check: the rules sent and the long ones */
  /* 2.4.5: the rules are a real system message; for a model whose template refuses one, the Models engine puts them in the message */
  if (brief) messages.unshift({ role: "system", content: brief });
  const learn = (isLocalSeat ? (!turnModel || (turnModel.billions >= 4 && !small)) : true) && turnPayload && /Skill cards for this message|ICM router:|Web results \(|Recipe from the shared library|Dictionary entry/.test(turnPayload.text || "");   /* 2.6.58: cards picked by the router (a41020e) count too */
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
  const isLocal = mode === "local" || (provider === "custom" && /^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || ""));
  window.__turnLocal = isLocal;
  const quick = isLocal && !!turnModel && turnModel.level === 1;
  let base = provider === "custom" ? cfg.baseUrl || "" : "", sent = messages, r = null;
  if (isLocal) {
    r = await MeridianEngines.ask("models", "answer", { messages: messages, model: turnModel, base: base, name: who ? who.name : "", route: turnRoute, slot: curRole, chat: view.id }, { from: "chat", run: "chat-answer" });
    if (r.verdict === "not-here") { base = r.output.base; sent = r.output.messages; }   /* Core takes no work now: the app's own agent sends it */
    /* what the model's tools brought into the turn: words from a page or a file stop anything that would act by itself; a picture is shown with the answer */
    else if (r.output && r.output.tools) { if (r.output.taint) { meTainted = true; const cv = curChat(); if (cv) cv.untrusted = true; } if (r.output.media && !turnMedia) turnMedia = r.output.media; }
  }
  if (!r || r.verdict === "not-here") r = await MeridianEngines.ask("models", "online", { seat: { mode: mode, provider: provider, model: who && who.model || "" }, local: isLocal, base: base, messages: sent, quality: quick ? "fast" : "", steps: quick ? 3 : 0,
    onStart: function (id) { live = { id: id, text: "", status: "Starting…", seat: who ? who.name : seatName(cfg.activeSeat) }; paint(); } }, { from: "chat", run: "chat-answer" });
  return r.output || { ok: false, stopped: r.state === "stopped", message: r.state === "stopped" ? "Stopped by you." : r.why || "The model did not answer." };
}
/* Stop: whatever the engines do for this turn */
function cancelTurn() { ["chat-answer", "chat-web", "chat-translate"].forEach(MeridianEngines.stop); }
chatSlot("late", coreAdd);   /* an answer that finished in Core while Chat was closed */
function coreAdd(p, res) {
  const c = chats.find(function (x) { return x.id === p.chat; });
  if (!c || !res.ok) return;
  c.messages.push({ role: "assistant", ts: Date.now(), seat: p.model, content: "_Finished while Chat was closed (" + p.model + ")._\n\n" + res.content });
  c.updated = Date.now(); saveChats(chats); paint();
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
    } catch (e) { /* a bad file is left off the retry */ }
  }
  try {
    if (userSaved && room && Array.isArray(room.messages)) {
      const last = room.messages[room.messages.length - 1];
      if (!last || last.role !== "assistant" || last.tool) {
        room.messages.push({ role: "assistant", content: "Stopped by you.", ts: Date.now(), seat: "Meridian" });
      }
      room.updated = Date.now();
      try { saveChats(chats); } catch (e) { /* the chat may not be stored: the line is on screen */ }
    } else {
      try { toast("Stopped. Your draft and attachments are ready to retry."); } catch (e) { /* no toast: the draft is still there to retry */ }
    }
  } catch (e) { /* the stopped line may not be saved: the turn still ends */ }
  try {
    const phone = MeridianPage.need("chat.phonepage");
    if (phone && typeof phone.guardStop === "function") phone.guardStop();
  } catch (e) { /* the guard may be missing: the turn still ends */ }
  try { stopTurnTimer(); } catch (e) { /* the timer may already be gone */ }
  turnTimer = 0;
  turnStart = 0;
  turnPayload = null;
  turnModel = null;
  turnRoute = null;
  turnSteps = [];
  pendingFacts = "";
  userStop = false;
  live = null;
  webBusy = false;
  busy = false;
  meAuto = null;
  buildAsk = null;
  try { paint(); } catch (e) { /* the screen may not redraw: the turn is stopped */ }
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
    } catch (e) { /* a bad attachment stays off the retry */ }
  }
  try {
    if (userSaved && room && Array.isArray(room.messages)) {
      const last = room.messages[room.messages.length - 1];
      if (!last || last.role !== "assistant" || last.tool) {
        room.messages.push({ role: "assistant", content: "This turn could not finish. Please try again.", ts: Date.now(), seat: "Meridian" });
      }
      room.updated = Date.now();
      try { saveChats(chats); } catch (e) { /* the chat may not be stored: the retry line is shown */ }
    } else if (!userSaved) {
      try { toast("Couldn't prepare this message. Your draft and attachments are ready to retry."); } catch (e) { /* no toast: the draft is still in the box */ }
    }
  } catch (e) { /* the failure line may not be saved: the turn still ends */ }
  try {
    const phone = MeridianPage.need("chat.phonepage");
    if (phone && typeof phone.guardStop === "function") phone.guardStop();
  } catch (e) { /* the guard may be missing: the composer still frees */ }
  try { stopTurnTimer(); } catch (e) { /* the timer may already be stopped */ }
  turnTimer = 0;
  turnStart = 0;
  turnPayload = null;
  turnModel = null;
  turnRoute = null;
  turnSteps = [];
  pendingFacts = "";
  userStop = false;
  live = null;
  webBusy = false;
  busy = false;
  meAuto = null;
  buildAsk = null;
  try { paint(); } catch (e) { /* the screen may not redraw: the composer is free */ }
}

/* ---------- send ---------- */
async function sendMessage() {
  let mediaRoom = null, turnAttachments = [], turnUserSaved = false, turnStarted = false;
  try {
  if (busy) return;
  if (attBusy) { toast("Wait until the attachment is ready, then send again."); return; }
  /* No selected model is valid: the model-free Concierge/card path below still answers without activating a provider. */
  /* one assistant, two windows: what Aurora's rules do for certain (open, switch, read the phone, Self-Test, a model's port) is
     hers, also when no model is there; she asks before anything changes, and what she says stays in this conversation */
  const AUh = window.MeridianAurora, does = !xShown && !xForceModel && !pendingAtt.length && !(proj() && (proj().files || []).length) && !meFromRun && AUh && typeof AUh.hers === "function" ? AUh.hers(draft) : "";
  if (!does && X.choice === "local" && !meshUsable().length) { toast("Add a model first (Local models)."); xsheet = "mesh"; paint(); return; }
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
  if (!blocked && !drawing && diagramAsk(text)) await openAskedDiagram(text);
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
  if (typeof follow === "function") follow(true);
  turnUserSaved = true;
  if (c.messages.length === 1 && !c.named) c.title = (text || att.map(function (a) { return a.name; }).join(", ")).slice(0, 40);
  c.updated = Date.now(); saveChats(chats); paint();
  if (blocked) {
    live = null; c.messages.push({ role: "assistant", content: blocked, ts: Date.now(), seat: seatName(cfg.activeSeat) });
    c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; paint(); return;
  }
  if (does && !turnHasFiles && !runTaint) {
    const msg = { role: "assistant", content: "Aurora does this.", ts: Date.now(), seat: "Aurora · no model" }; let saidNow = "";
    live = null; c.messages.push(msg); c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; paint();
    AUh.take(text, function (words) { saidNow = (saidNow ? saidNow + "\n\n" : "") + String(words).trim(); msg.content = saidNow.slice(-4000); c.updated = Date.now(); saveChats(chats); if (curChat() === c) paint(); });
    return;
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
  let rescueNote = "";
  /* the Models engine picks and starts the model for this message (a command's output stays with the model that asked for it);
     without Local models on, it only says which one is loaded */
  turnStart = turnStart || Date.now();
  const lead = await MeridianEngines.ask("models", "ready", { text: text, images: images.length > 0, files: texts.length > 0, keep: !!shownLabel, look: !(X.mesh && X.mesh.on) }, { from: "chat", run: "chat-model" });
  if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
  curRole = lead.output ? lead.output.slot : "chat"; turnModel = lead.verdict === "ready" ? lead.output.model : null;
  const startFail = lead.output && lead.output.failed || [];
  let onMesh = !!(X.mesh && X.mesh.on && turnModel);
  if (onMesh || lead.verdict === "failed") {
    const base = (cfg.seats || []).find(function (x) { return x.id === "localqwen"; }) || { id: "localqwen", name: "Local" };
    if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(cfg.baseUrl || "")) { cfg.baseUrl = "http://127.0.0.1:" + MAIN_PORT + "/v1"; try { saveCfg(cfg); } catch (e) { /* the new address may not be stored */ } }
    queue = [Object.assign({}, base, { id: "localqwen", name: lead.output.model.name, mode: "online", provider: "custom", model: "local" })].concat(queue.filter(function (x) { return x.stay && x.id !== "localqwen" && x.provider !== "custom" && x.mode !== "local"; }));
    try { if (!MeridianPhone.hasProviderKey("custom")) MeridianPhone.saveProviderKey("custom", "local"); } catch (e) { /* the local key may not be stored */ }
  }
  if (lead.verdict === "failed") {
    const m = lead.output.model, others = startFail.length ? startFail.join(" and ") + " did not start. " : "", os = X.online ? rescueSeat() : null;
    rescueNote = others + String(lead.output.why).split("\n")[0];
    rescueLog(m.name, rescueNote, os ? "online " + os.name : "card");
    if (os) queue = [os];
    else { live = null; c.messages.push({ role: "assistant", content: await rescueCard(text, others + lead.output.why), ts: Date.now(), seat: m.name, mesh: "Mesh · " + m.why }); c.updated = Date.now(); saveChats(chats); busy = false; turnPayload = null; stopTurnTimer(); turnStart = 0; paint(); return; }
  }
  /* 3.0.00 Core · Translator: a local model speaks English. With the Translator on and its pack on the phone, a Croatian
     message goes to the model in English and the answer comes back in Croatian; the original stays one tap away. If the
     translation fails, the model gets the message as written. */
  let langFrom = "", askText = text; const tr = function (q) { return MeridianEngines.ask("knowledge", "translate", q, { from: "chat", run: "chat-translate" }); };
  if (onMesh && !shownLabel && text) {
    /* what is said is what happens: only a message that is not English is translated */
    live = { id: "", text: "", status: replyLang(text) === "hr" ? "Translating for the model…" : "Reading your question…", seat: turnModel.name }; paint();
    const fm = await tr({ text: text, to: "model" });
    if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
    const um = c.messages[c.messages.length - 1];
    if (fm.verdict === "done" && um && um.role === "user") { um.en = askText = fm.output.text; langFrom = fm.output.from; }
  }
  let ctx = { text: "", used: [], sources: [] };
  if (!shownLabel) { live = { id: "", text: "", status: "Looking in Meridian's library…", seat: turnModel ? turnModel.name : seatName(cfg.activeSeat) }; paint(); }
  if (!shownLabel) { try { ctx = await gatherContext(askText, onMesh ? turnModel.billions : 0, att.length > 0, onMesh && turnModel.small, onMesh); } catch (e) {} }
  if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
  /* 3.0.00 the route decides per request whether the model may think (turnThinks) */
  turnRoute = ctx.route || null;
  if (ctx.text) turnPayload.text = ctx.text + (turnPayload.text ? "\n\n" + turnPayload.text : "");
  /* 3.0.00 the reply's language, said per turn: a small model drifted into Croatian on an English message (Croatian cards,
     memory or adapter data in its material). The model got the message in English when the Translator ran (langFrom), so
     it answers in English and the Translator brings it back. */
  if (onMesh && !shownLabel && text) {
    const rl = langFrom ? "en" : replyLang(text);
    turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + (rl === "hr" ? "[Reply in Croatian: the user wrote in Croatian.]" : "[Reply in English: the user wrote in English.]");
  }
  /* 2.4.5: without web results the first model may ask for one search with a NEED_WEB line */
  let needOk = !shownLabel && !ctx.web && !smallTalk(text) && /^(wanted|allowed)$/.test((await MeridianEngines.ask("research", "web", { text: text, local: !!onMesh, decide: true }, { from: "chat" })).verdict);
  if (needOk) turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + NEED_HINT;
  const escHint = "[If this needs knowledge or reasoning you do not have, reply with only the word ESCALATE.]";
  if (onMesh && turnModel.canStep && !ctx.small) turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + escHint;
  /* Heat Guard (Phone page): while a local model answers, Core's readings are checked every 5 s; at a limit the model
     pauses (or stops, with Safeguard off) and resumes once every reading is at or below Safeguard. */
  let heat = null;
  if (onMesh && MeridianPage.need("chat.phonepage")) MeridianPage.need("chat.phonepage").guardStart(function (info) { heat = info; if (live && live.id) cancelTurn(live.id); }, function (msg) { if (live) { live.status = msg; paint(); } });
  let failed = false;
  /* one answer from a seat; an error comes back as text with failed = true; repeated rules are taken out */
  let dead = false;
  const toolRan = {};
  let toolMiss = false;
  let toolCap = false;
  const ask = async function (s2) {
    try {
      const t = await agentTurn(c.messages, s2); failed = false;
      if (!onMesh) return t;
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
    const notes = [];
    if (i === 0 && startFail.length) notes.push(startFail.join(" and ") + " did not start");
    /* the Models engine takes a failed or unsure answer: the same model again with the cause removed, or a stronger one. A stronger
       one that fails too never replaces an answer that is already here. true: the turn was stopped and closed. */
    const better = async function () {
      let good = failed ? null : { reply: reply, model: turnModel, seat: seat };
      while (onMesh && i === 0 && !heat && !userStop) {
        const r = await MeridianEngines.ask("models", "better", { model: turnModel, reply: reply, error: failed, question: askText }, { from: "chat", run: "chat-model" });
        if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return true;
        const o = r.output || {}; if (o.note) notes.push(o.note);
        if (r.verdict !== "same" && r.verdict !== "next") {
          if (!failed) break;
          failed = false;
          if (good) { notes.push(turnModel.name + " could not answer"); reply = good.reply; turnModel = good.model; seat = good.seat; } else { reply = o.why || r.why || reply; dead = true; }
          break;
        }
        turnModel = o.model; seat = Object.assign({}, seat, { name: turnModel.name });
        if (!turnModel.canStep && turnPayload && turnPayload.text) turnPayload.text = turnPayload.text.replace(escHint, "");
        reply = await ask(seat);
        if (halt()) break;
        if (!failed) good = { reply: reply, model: turnModel, seat: seat };
      }
      return false;
    };
    if (failed && await better()) return;
    /* 3.0.00 the last step of the chain: no local model could answer. An online seat with a key answers (said so above
       the answer); without one, the closest card from the library comes with the reason. The turn never ends empty. */
    if (dead && i === 0 && !heat && !userStop) {
      const os = X.online ? rescueSeat() : null;
      rescueLog(onMesh ? turnModel.name : "", reply, os ? "online " + os.name : "card");
      if (os) {
        live = { id: "", text: "", status: "Local models could not answer · asking " + os.name + " online…", seat: os.name }; paint();
        const why0 = String(reply).split("\n")[0]; onMesh = false; seat = os;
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
          const wr = await MeridianEngines.ask("research", "web", { q: q, noCard: !!ctx.noCard }, { from: "chat", run: "chat-web" }), wb = wr.output || { text: "", engine: "", why: wr.why };
          webBusy = false;
          if (halt()) { /* stopped while the search ran */ }
          else if (wb.text) {
            turnPayload.text = (turnPayload.text ? turnPayload.text + "\n\n" : "") + wb.text;
            ctx.sources = wb.sources; ctx.web = true; ctx.untrusted = true; ctx.fromFetch = true; ctx.query = q; ctx.engine = wb.engine;
            reply = await ask(seat);
            halt();
          } else reply = String(reply).replace(NEED_ALL, "").trim() || ("Web search found nothing for \"" + q + "\" (" + wb.engine + ": " + String(wb.why).slice(0, 80) + ").");
        } else webBusy = false;
      }
    }
    if (!failed && !dead && await better()) return;
    if (onMesh && i === 0) reply = String(reply).replace(/^[^\S\n]*ESCALATE[^\S\n]*$/m, "").trim() || "(no answer)";
    reply = String(reply).replace(NEED_ALL, "").replace(/^\n+|\s+$/g, ""); if (!reply.trim()) reply = "(no answer)";
    /* 3.0.00 Chat checks the model's arithmetic: the calculator's exact result was in the material; an answer that does not
       contain it got the sum wrong (or skipped it), so the exact result is put under it, said plainly */
    reply = calcCheck(reply, ctx);
    if (i === 0 && !failed && !userStop && !heat) { try { const formatted = await formatSmallRole(text, reply); if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return; if (formatted) reply = formatted; } catch (e) { /* formatting can fail: the reply stays as it is */ } }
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
      if (toolCap && !userStop && !heat) reply = String(reply).trimEnd() + "\n\n_Three commands already ran in this turn. Anything still in a command block waits for a tap._";
    }
    live = null;
    const outBlock = contentBlocked(reply); if (outBlock) reply = outBlock;
    reply = String(reply).replace(new RegExp("^\\s*(" + (cfg.seats || []).map(function (x) { return String(x.name).replace(/[^\w ]/g, ""); }).filter(Boolean).join("|") + "):\\s*(?=\\S)"), "");
    if (/No local model yet/i.test(reply)) reply = seat.name + ": no local model yet. Open the menu → Local models and add one.";
    /* what the reply asks to keep (LESSON lines, a LEARN_CARD, OPEN_APP) is taken out of it and kept by the Knowledge engine */
    const kept = (await MeridianEngines.ask("knowledge", "reply", { reply: reply, question: text, model: seat.name, used: (ctx.recipes || []).concat(ctx.used || []).filter(function (x) { return x !== "dictionary"; }),
      read: (ctx.sources || []).filter(function (x) { return x && x.read; }).map(function (x) { return x.u; }), cards: !outBlock, lessons: i === 0 && !failed && !userStop && !heat && !toolMiss }, { from: "chat" })).output || { clean: String(reply), open: [], saved: [] };
    let shownReply = kept.clean;
    /* 2026-11-13: RUN_COMMAND: <app>: <command> from the model → a Run button (the person taps and confirms); missing apps said plainly */
    let runCmds = [];
    if (!outBlock && MeridianPage.need("shell.roster")) { try { const pr = MeridianPage.need("shell.roster").proposals(shownReply); runCmds = pr.cmds; if (pr.cmds.length || pr.refused.length) shownReply = (pr.clean || shownReply) + (pr.refused.length ? "\n\n_" + "Not offered" + ": " + pr.refused.join("; ") + "._" : ""); } catch (e) { /* proposals can fail: the reply stays plain */ } }
    let enReply = null;
    if (langFrom && i === 0 && !failed && !outBlock) {
      live = { id: "", text: "", status: "Translating the answer…", seat: seat.name }; paint();
      const fo = await tr({ text: shownReply, to: "owner", lang: langFrom });
      if (finishStoppedTurn(mediaRoom, turnAttachments, turnUserSaved)) return;
      live = null;
      if (fo.verdict === "done") { enReply = shownReply; shownReply = fo.output.text; }
    }
    const trainReply = String(enReply || shownReply).slice(0, 6000);   /* the answer as the model wrote it, before the mesh note */
    if (onMesh && i === 0 && notes.length && !failed && !heat) shownReply = "_" + notes.join("; ") + "; " + turnModel.name + " answered._\n\n" + shownReply;
    const aMsg = { role: "assistant", content: shownReply, cmds: runCmds, open: kept.open, learned: kept.saved, ts: Date.now(), seat: seat.name, mesh: (onMesh && i === 0) ? "Mesh · " + turnModel.why : "", skills: i === 0 ? ctx.used : [], web: i === 0 ? ctx.sources : [], recipes: i === 0 ? (ctx.recipes || []) : [], route: i === 0 ? (ctx.route || null) : null, mind: i === 0 ? (ctx.mind || []) : [], examples: i === 0 ? (ctx.examples || []) : [], aurora: i === 0 ? (ctx.aurora || []) : [] };
    if (i === 0 && (ctx.web || ctx.fromFetch || loopTainted === "fetch")) { aMsg.fromFetch = true; c.untrusted = true; }
    if (i === 0 && (turnHasFiles || loopTainted === "file")) { aMsg.fromFile = true; c.untrusted = true; }
    if (i === 0 && (ctx.untrusted || turnUntrusted || loopTainted)) { aMsg.fromUntrusted = true; c.untrusted = true; }
    c.messages.push(aMsg);
    if (enReply) c.messages[c.messages.length - 1].en = enReply;
    /* M3 under the answer: llama.cpp's own speed when the phone answered ("offline"), or "online" for a cloud model */
    if (!failed) { const lm = c.messages[c.messages.length - 1], lres = window.__lastRes; lm.net = window.__turnLocal ? "offline" : "online"; if (window.__turnLocal && lres && Number(lres.tps) > 0) lm.tps = Math.round(Number(lres.tps) * 10) / 10; if (window.__turnLocal && lres && lres.cost) lres.cost.then(function (n) { if (n) { lm.cost = n; saveChats(chats); paint(); } }); if (window.__turnLocal && lres && lres.chosen) lm.chosen = String(lres.chosen).slice(0, 200); if (window.__turnLocal && lres && lres.tools && lres.tools.length) { lm.tools = lres.tools.slice(0, 12); lm.web2 = !!lres.web; if (lres.web) lm.fromFetch = true; } }
    if (i === 0 && ctx.web && ctx.noCard && !outBlock && !failed && !userStop && !heat) MeridianEngines.ask("research", "keep", { question: askText, answer: enReply || shownReply, sources: ctx.sources, engine: ctx.engine, q: ctx.query, model: seat.name }, { from: "chat" });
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
    if (i === 0 && !failed && !outBlock && !heat && !userStop && !toolMiss) MeridianEngines.ask("knowledge", "outcome", { answer: { t: Date.now(), role: curRole, model: onMesh ? turnModel.name : seat.name, prompt: String(askText).slice(0, 4000), reply: trainReply, outcome: (/^Output of `/.test(askText) || meAuto ? null : "unknown") } }, { from: "chat" });
    /* Teacher in the background: a local answer to the owner's own question (runs judge commands, so not those) */
    if (i === 0 && !failed && !outBlock && !heat && !userStop && !meAuto && !/^Output of `/.test(askText) && (onMesh || seat.mode === "local" || seat.id === "localqwen")) teacherBackground(curRole, String(askText).slice(0, 4000), trainReply);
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
  let ok = false; try { ok = window.confirm("Send this?\n\n" + cmd); } catch (e) { /* no confirm dialog: the command is not sent */ }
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
  } catch (e) { /* the port check is missing: the send goes on */ }
  /* 2026-11-13: family: apps / family: commands / core: status, and plain "not installed" / "not commandable yet" answers */
  const fam = (!busy && !pendingAtt.length && text && MeridianPage.need("shell.roster")) ? (function () { try { return MeridianPage.need("shell.roster").answer(text); } catch (e) { return null; } })() : null;
  if (fam) { sayHere(text, fam); return; }
  const cmd = (!busy && !pendingAtt.length) ? nullcloudCommand(text) : null;
  if (cmd && MeridianPage.need("shell.roster") && !MeridianPage.need("shell.roster").has("nullcloud")) { sayHere(text, "NullCloud is not installed on this phone, so nothing was sent."); return; }
  if (!cmd || !(window.MeridianData || window.MeridianBrain)) return sendMessage();
  brainSync();
  let r = "missing";
  if (window.MeridianData && MeridianData.available() === "1") {   /* NullCloud's cmd port in Core; NullCloud takes it when opened */
    try { r = MeridianBus.send("cmd.nullcloud", { kind: "note", from: "chat", url: cmd.url, text: cmd.url || text, subject: cmd.action ? "nullcloud:action=" + cmd.action : "nullcloud:from=chat", ts: Date.now() }).ok ? "sent" : "missing"; } catch (e) { /* the handoff failed: the reply below still answers */ }
  } else {
    try { r = String(MeridianBrain.openNullCloud(cmd.url, cmd.action ? "nullcloud:action=" + cmd.action : "nullcloud:from=chat")); } catch (e) { /* NullCloud did not open: the reply below still answers */ }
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
chatSlot("typing", turnAhead);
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
      let t = MeridianText.split(m.content).answer.replace(/\s+/g, " ").trim();
      if (!t || t.charAt(0) === "_") return;
      if (t.length > 800) t = t.slice(0, 799) + "…";
      turns.push({ r: m.role === "assistant" ? "chat" : "user", t: t });
    });
    MeridianData.put("chat", "talk", JSON.stringify({ at: Date.now(), turns: turns.slice(-12) }));
  } catch (e) { /* Core may be away: the chat is still saved */ }
}
if (typeof saveChats === "function" && !saveChats._sharedTalk) {
  const saveChatsOnly = saveChats;
  saveChats = function (c) { saveChatsOnly(c); publishChatTalk(c); };
  saveChats._sharedTalk = true;
}
