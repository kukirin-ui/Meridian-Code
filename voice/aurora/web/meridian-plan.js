/* MERIDIAN_PLAN  meridian-plan.js (voice/aurora): Aurora's plan across the engines. A request becomes a short list of asks
   (MeridianEngines, at most MAX steps); a step can take what an earlier step gave. She runs them one after another under one
   run id, shows each on the family's steps sheet, looks at each step's verdict, and stops, or takes the declared other way,
   when one fails.

   Who makes the plan, cheapest first:
     0 words     what the words mean, in three languages (meridian-words.js): one order or several, nothing guessed
     1 rules     the phone, Health and the model ports by their own words (direct); the front door's route for one engine
                 (meridian-door.js); a request joined with "and then" is cut at its joints and each part goes the same way
     2 the model only for a joined request the rules do not cover: Core's job "agent" writes the steps, held by a grammar that
                 has nothing but the asks of this build, their inputs, links to earlier steps, and the addresses, folders and
                 ports that stand in the request itself. It says in one short sentence what it will do before the steps:
                 small models pick better tool inputs when they may reason first than when the bare answer is forced
                 ("The Constraint Tax", arXiv 2605.26128: valid JSON is not a right answer; rationale before the call helped)
   check(plan, text) judges every plan before anything runs, a rule's and a model's alike. A plan that does not pass is
   refused; it is never repaired by guessing.

   window.MeridianPlan
     direct(text)             a plan by the phone's, Health's and the models' own words, or null
     make(text, pick, single) -> Promise of { plan } | { pick } (one engine without an ask: hand it over;
                              refused: why several steps were not made of it) | { chat: true }; single: the owner chose the engine
     check(plan, text)        "" or why it is refused
     needsYes(plan)           it changes the phone, files or costs long work: asked first
     say(plan)                the steps in words
     run(plan, { text })      -> Promise of { ok, words, text, stopped, handover, steps, run }
     grammar(text), prompt(text), read(raw, text)   the model's part (tests)
     stop()                   stops the plan that runs */
(function (W) {
  "use strict";
  var E = W.MeridianEngines; if (W.MeridianPlan || !E) return;
  var MAX = 6, seq = 0, now = null;
  var APPS = ["core", "chat", "gaming", "parallel", "nullcloud", "glegoo"];
  var DO = ["free-memory", "internet", "wifi-on", "wifi-restart", "data-on", "data-restart", "airplane-off", "battery-saver", "open-app", "open-settings", "copy"];
  var READ = ["all", "battery", "temperature", "memory", "cpu", "gpu", "network", "storage", "apps"];
  function clip(s, n) { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function stop1(s) { return String(s || "").trim().replace(/(?<![.\s])[.\s]+$/, ""); }

  /* the inputs an ask declares in ASKS ("{ url, question }"), for engines whose own names for them are read, not assumed */
  function declared(k) {
    var t = E.ASKS[k] ? E.ASKS[k][1] : "", i = t.indexOf("{"), d = 0, out = [], cur = "", c;
    if (i < 0) return out;
    for (i++; i < t.length; i++) {
      c = t[i];
      if ("{[(".indexOf(c) >= 0) d++; else if ("}])".indexOf(c) >= 0) { if (!d && c === "}") break; d--; }
      if (c === "," && !d) { out.push(cur); cur = ""; } else if (!d && "}])".indexOf(c) < 0) cur += c;
    }
    out.push(cur);
    return out.map(function (x) { return (/[a-zA-Z]\w*/.exec(x) || [""])[0]; }).filter(Boolean);
  }
  function under(k, names) { var d = declared(k); return names.filter(function (n) { return d.indexOf(n) >= 0; })[0] || ""; }
  function named(k, map) {   /* our field -> the name the ask has for it; null when a needed one has none */
    return function (i) {
      var o = {}, bad = false;
      Object.keys(i).forEach(function (f) { var n = under(k, map[f]); if (n) o[n] = i[f]; else if (f === Object.keys(map)[0]) bad = true; });
      return bad ? null : o;
    };
  }
  /* a text as a diagram (media/diagram): a Mermaid block as it is, else the text's own first lines or sentences, in their order */
  function drawn(i) {
    var t = String(i.task || ""), m = /```mermaid\s*\n([\s\S]*?)```/.exec(t), has = declared("media.diagram"); if (has.indexOf("work") < 0) return null;
    if (m && has.indexOf("mermaid") >= 0) return { mermaid: m[1], show: true };
    var L = t.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean); if (L.length < 2) L = t.split(/(?<=[.!?])\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return L.length ? { work: L.slice(0, 12).map(function (x) { return { line: x.slice(0, 80) }; }), show: true } : null;
  }
  var TEXTS = ["text", "prompt", "task", "ask", "request", "q", "question", "what", "about"];

  /* what she may ask for. in: field -> "text" | "url" | "path" | "port" | "bool" | [values], "?" at the end: may be left out;
     main: the field an earlier step's text goes to; input(i): the ask's own form of it (null: this build cannot);
     yes: asked first; route: the front door's page for the same work; other: the declared other way when it fails */
  var TOOLS = {
    "phone.read": { what: "read what the phone is doing now", kind: "check", "in": { what: READ }, say: function (i) { return "read the phone's " + (i.what === "all" ? "state" : i.what); } },
    "phone.do": { what: "do one thing on the phone: on is only for internet and battery-saver, app only for open-app, which only for open-settings, text only for copy", kind: "tool", main: "text", yes: function (i) { return ["open-app", "open-settings", "copy"].indexOf(i["do"]) < 0; },
      "in": { "do": DO, "on?": "bool", "app?": APPS, "which?": ["settings", "developer"], "text?": "text" },
      say: function (i) { var d = i["do"], s = d === "internet" || d === "battery-saver" ? " " + (i.on ? "on" : "off") : ""; return { "free-memory": "free memory by closing background apps", "internet": "switch the internet" + s + " for this app", "wifi-on": "turn Wi-Fi on", "wifi-restart": "turn Wi-Fi off and on", "data-on": "turn mobile data on", "data-restart": "turn mobile data off and on", "airplane-off": "turn airplane mode off", "battery-saver": "turn the battery saver" + s, "open-app": "open " + i.app, "open-settings": "open Android's settings", "copy": "copy the text" }[d] || d; } },
    "assurance.health": { what: "see what is late, off or failed in Meridian", kind: "check", "in": {}, say: function () { return "look at Health"; } },
    "assurance.selftest": { what: "start Meridian's Self-Test", kind: "check", yes: true, "in": { size: ["quick", "full"] }, input: function (i) { return { "do": "start", size: i.size }; }, say: function (i) { return "start the " + i.size + " Self-Test"; } },
    "knowledge.find": { what: "look a question up in the phone's own library", kind: "search", main: "question", "in": { question: "text" }, input: function (i) { return { q: i.question, room: "small" }; }, say: function (i) { return "look up \"" + clip(i.question, 50) + "\" in the library"; } },
    /* only when he names Google: what he asks leaves the phone, through GleGoo and by its rule in Core */
    "knowledge.google": { what: "look a question up in Google's manuals for developers", kind: "search", main: "question", hidden: true, "in": { "question?": "text", "hand?": "text" }, input: function (i) { return i.hand ? { hand: i.hand } : { q: i.question, chars: 1800 }; }, say: function (i) { return i.hand ? "give it to GleGoo" : "ask Google's manuals about \"" + clip(i.question, 50) + "\""; }, out: function (o) { return o.text || o.note; } },
    "models.state": { what: "see which models run on which port", kind: "check", "in": {}, say: function () { return "see which models run"; }, out: function (o) {
      var up = (o.ports || []).filter(function (p) { return p.state === "loaded"; });
      return (up.length ? up.map(function (p) { return (p.running || p.role || "a model") + " runs on " + p.port; }).join(", ") : "No model is running now") + (o.freeMb > 0 ? ". " + (o.freeMb / 1024).toFixed(1) + " GB of memory is free" : "") + "."; } },
    "models.serve": { what: "start (on true) or stop (on false) the model on a port", kind: "model", yes: true, "in": { port: "port", on: "bool" }, input: function (i) { return { port: Number(i.port), on: i.on }; }, say: function (i) { return (i.on ? "start" : "stop") + " the model on " + i.port; } },
    "run.code": { what: "run a piece of Python or JavaScript in the Sandbox", kind: "tool", yes: true, hidden: true, "in": { lang: ["python", "javascript"], code: "text" },
      input: function (i) { var f = i.lang === "python" ? "main.py" : "main.js"; return { lang: i.lang, files: [{ path: f, text: i.code }], cmd: (i.lang === "python" ? "python3 " : "node ") + f }; }, say: function (i) { return "run the " + i.lang + " code in the Sandbox"; }, out: function (o) { return o.out ? "It printed: " + String(o.out).trim() : "It printed nothing."; } },
    "repair.diagnose": { what: "say what is wrong from an error text, changing nothing", kind: "check", main: "error", route: "fixer", "in": { error: "text" }, say: function () { return "find the cause of the error"; }, out: function (o) {
      var c = (o.causes || [])[0], f = (o.fixes || [])[0]; return stop1(o.summary) + "." + (c && c.text ? " " + stop1(c.text) + "." : "") + (f && f.title ? " To do: " + stop1(f.title) + "." : ""); } },
    "repair.fix": { what: "fix a program that fails and run it to prove it", kind: "tool", yes: true, hidden: true, route: "fixer", "in": { lang: ["python", "javascript", "c", "cpp"], code: "text", "error?": "text" },
      input: function (i) { var o = { lang: i.lang, files: [{ path: { python: "main.py", javascript: "main.js", c: "main.c", cpp: "main.cpp" }[i.lang], text: i.code }] }; if (i.error) o.error = i.error; return o; },
      say: function () { return "fix the program and run it to prove it"; }, out: function (o) { return stop1(o.note || "It passes now") + "." + (o.files && o.files[0] ? "\n" + o.files.map(function (f) { return f.text; }).join("\n") : ""); },
      other: { ask: "repair.diagnose", when: function (i) { return !!i.error; }, "in": function (i) { return { error: i.error }; } } },
    "build.project": { what: "change a project folder", kind: "tool", main: "task", yes: true, route: "coder", "in": { folder: "path", task: "text" }, input: function (i) { return { root: i.folder, task: i.task }; }, say: function (i) { return "work on " + i.folder; }, out: function (o) { return stop1(o.summary || o.note || "The Coder ended") + "." + (o.changed && o.changed.length ? " Changed: " + o.changed.join(", ") + "." : ""); } },
    "build.program": { what: "write a new program or web page and test it", kind: "tool", main: "task", yes: true, route: "codegen", "in": { task: "text", "whole?": "bool" }, input: function (i) { var o = { prompt: i.task }; if (i.whole) o.whole = true; return o; }, say: function (i) { return "write " + (i.whole ? "the whole project" : "the program") + " and test it"; }, out: function (o) { return stop1(typeof o.note === "string" && o.note || "The program is written") + "." + (o.files && o.files.length ? " Files: " + o.files.map(function (f) { return f.path; }).join(", ") + "." : ""); } },
    "lab.case": { what: "look into Android's own parts on this phone", kind: "tool", main: "task", yes: true, route: "lab", "in": { task: "text" }, input: named("lab.case", { task: TEXTS }), say: function () { return "give it to the Lab"; } },
    "media.make": { what: "make a picture or an animation", kind: "tool", main: "task", yes: true, route: "media", "in": { task: "text" }, input: named("media.make", { task: TEXTS }), say: function () { return "make the picture"; } },
    "media.diagram": { what: "draw a diagram from a text", kind: "tool", main: "task", only: true,   /* only: the earlier step's text alone, the request is no part of the picture */
      route: "media", "in": { task: "text" }, input: drawn, say: function () { return "draw the diagram"; },
      out: function (o) { return o && o.boxes ? "The diagram is open: " + o.boxes + (o.boxes === 1 ? " box" : " boxes") + ", the text's own lines in their order. Links the text does not state are not drawn." : ""; } },
    "research.read": { what: "read a web page and take its text", kind: "search", route: "web", "in": { url: "url", "question?": "text" }, input: named("research.read", { url: ["url", "link", "address"], question: ["question", "q", "ask", "task", "text"] }), say: function (i) { return "read " + clip(String(i.url).replace(/^https?:\/\//, ""), 40); } }
  };
  /* what this build can ask: the ask is in ASKS and its declared inputs hold what the tool needs */
  function can(k) {
    var T = TOOLS[k]; if (!T || !E.ASKS[k]) return false;
    if (!T.input || !T.input.length) return true;
    var probe = {}; Object.keys(T["in"]).forEach(function (f) { probe[f.replace("?", "")] = "x"; });
    try { return !!T.input(probe); } catch (e) { return false; }
  }
  function step(k, i, uses) { var s = { ask: k, input: i || {} }; if (uses) s.uses = uses; return s; }
  function plan(by, steps) { return { by: by, steps: steps }; }

  /* ---------------------------------------------------------------- the check: every plan, before anything runs */
  var LINK = /https?:\/\/[^\s"'<>)\]]+/g, PATH = /(?:~|\/sdcard|\/storage\/emulated\/0)\/[\w./-]*[\w-]/g, PORT = /\b80[89]\d\b/g;
  function found(text, re) { var m = String(text || "").match(re) || []; return m.map(function (x) { return x.replace(/[.,;:!?]+$/, ""); }).filter(function (x, i, a) { return a.indexOf(x) === i; }); }
  function stems(t) { return (String(t).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).map(function (w) { return w.slice(0, 4); }); }
  function check(p, text) {
    if (!p || !Array.isArray(p.steps) || !p.steps.length) return "it has no steps";
    if (p.steps.length > MAX) return "it has more than " + MAX + " steps";
    var seen = {}, own = {}; stems(text).forEach(function (w) { own[w] = 1; });
    for (var n = 0; n < p.steps.length; n++) {
      var s = p.steps[n], T = s && Object.prototype.hasOwnProperty.call(TOOLS, s.ask) ? TOOLS[s.ask] : null, at = "step " + (n + 1) + ": ";
      if (!T || !can(s.ask)) return at + "there is no " + String(s && s.ask).slice(0, 40) + " in this build";
      if (Object.keys(s).some(function (k) { return ["ask", "input", "uses"].indexOf(k) < 0; }) || !s.input || typeof s.input !== "object") return at + "it is not a step";
      var F = {}, i = s.input; Object.keys(T["in"]).forEach(function (f) { F[f.replace("?", "")] = { kind: T["in"][f], may: /\?$/.test(f) }; });
      for (var k in i) if (!Object.prototype.hasOwnProperty.call(F, k)) return at + s.ask + " takes no \"" + k + "\"";
      if (s.uses != null && (!T.main || !(s.uses === Math.floor(s.uses) && s.uses >= 0 && s.uses < n))) return at + "it can only take what an earlier step gave";
      for (var f in F) {
        var v = i[f], K = F[f].kind;
        if (v === undefined || v === null) { if (F[f].may || (f === T.main && s.uses != null)) continue; return at + s.ask + " needs " + f; }
        if (Array.isArray(K)) { if (K.indexOf(v) < 0) return at + f + " cannot be \"" + clip(v, 30) + "\""; }
        else if (K === "bool") { if (typeof v !== "boolean") return at + f + " is true or false"; }
        else if (typeof v !== "string" && K !== "port" || !String(v).trim()) return at + f + " is empty";
        else if (K === "url" && found(text, LINK).indexOf(v) < 0) return at + "the address is not in your request";
        else if (K === "path" && found(text, PATH).indexOf(v) < 0) return at + "the folder is not in your request";
        else if (K === "port" && found(text, PORT).indexOf(String(v)) < 0) return at + "the port is not in your request";
        else if (K === "text" && p.by === "model" && s.uses == null && !stems(v).some(function (w) { return own[w]; })) return at + "it says something you did not ask for";
      }
      if (s.ask === "phone.do") {
        var d = i["do"], want = { internet: "on", "battery-saver": "on", "open-app": "app", copy: "text" }[d];
        if (want && i[want] === undefined && !(want === "text" && s.uses != null)) return at + d + " needs " + want;
        if (["on", "app", "text"].some(function (x) { return i[x] !== undefined && x !== want; })) return at + d + " takes nothing of that kind";
      }
      var same = JSON.stringify([s.ask, i, s.uses == null ? "" : s.uses]); if (n && seen[same] === n - 1) return at + "it repeats the step before it"; seen[same] = n;
    }
    return "";
  }
  function needsYes(p) { return p.steps.some(function (s) { var y = TOOLS[s.ask].yes; return typeof y === "function" ? y(s.input) : !!y; }); }
  function say(p) { return p.steps.map(function (s, i) { var t = TOOLS[s.ask].say(s.input); return p.steps.length > 1 ? (i + 1) + ". " + t : t; }).join(p.steps.length > 1 ? "\n" : ""); }

  /* ---------------------------------------------------------------- 1 the rules */
  function plain(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/^\s*(please|molim( te)?|hey|can you|could you|mozes li|daj)[\s,]+/, "").replace(/[.!?\s]+$/, "").trim(); }
  /* a reading: the phone's word, and that it is this phone now and not a lesson about it ("how does ram work") */
  var TOPIC = [["battery", /\b(battery|baterij\w*)\b/], ["temperature", /\b(temperature|temperatur\w*|how (hot|warm)|overheat\w*|vruc\w*|grije|pregrij\w*|koliko je (vruc|top)\w*)\b/], ["memory", /\b(ram|memory|memorij\w*)\b/],
    ["storage", /\b(storage|disk|free space|space (left|free)|prostor\w*|pohran\w*)\b/], ["gpu", /\b(gpu|graphics chip|graficki)\b/], ["cpu", /\b(cpu|processor|procesor\w*)\b/], ["network", /\b(network|signal|wi-?fi|mrez\w*|internet)\b/], ["apps", /\b(installed apps|which apps|apps are installed|instalirane aplikacij\w*)\b/]];
  var LESSON = /\b(what (is|are) (a |an |the )?\w+( \w+)?$|how do(es)?|explain|why do(es)?|difference|better|best|should i|objasni|sto je|kako radi|zasto)\b/, NOTPHONE = /\b(code|script|project|app that|program|page|article|function|error|model|kod|skript\w*|projekt\w*|stranic\w*|clan\w*|greska)\b|https?:|[`{}]/;
  var ASKS_NOW = /\b(my|this|phone|phone's|mobitel\w*|how much|how many|how full|how hot|how warm|level|left|free|now|check|read|show|status|state|koliko|koji|kakv\w*|kolik\w*|stanje|procitaj|provjeri|pokazi|sad|trenutn\w*|slobodn\w*)\b/;
  var WEIGHT = /\b(free|release|clear|oslobodi|ocisti)\b.{0,20}\b(ram|memory|memorij\w*)\b/;
  function onOff(t) { return /\b(off|ugasi|iskljuci|disable)\b/.test(t) ? false : /\b(on|upali|ukljuci|enable)\b/.test(t) ? true : null; }
  /* the owner's own words, short, with typing faults, several orders in one sentence (meridian-words.js), as a plan that passes check */
  function worded(text) {
    var M = W.MeridianWords, w = M && M.steps(text); if (!w || w.length > MAX || !w.every(function (s) { return can(s.ask); })) return null;
    if (w.length === 1 && w[0].input["do"] === "free-memory") w = [step("phone.read", { what: "memory" }), w[0], step("phone.read", { what: "memory" })];
    var p = plan("rule", w); return check(p, text) ? null : p;
  }
  var GOOGLE = /\b(google\w*|gemini\w*|glegoo|gmail\w*|google drive|(?:my|moj\w*|na|s|u|on|from|in) (?:google )?drive\w*|colab\w*|notebooklm)\b|\b(?:my|moj\w*|u|on the|meinem?) (?:calendar|kalendar\w*|kalender)\b|\b(?:send|posalji|schick\w*)\b.{0,24}\b(?:e-?mail\w*|mail\w*)\b/;
  var ASKS_GOOGLE = /^(?:please |molim te |bitte )?(?:ask|pitaj|frag)(?: bei)? google(?:a|'s)?\b/, OPEN_GLEGOO = /^(?:please |molim te |bitte )?(?:open|otvori|pokreni|start|launch|offne) (?:the )?glegoo(?: app)?$/;
  function toGoogle(text) {
    var t = plain(text);
    /* what only Google can do (his mail, calendar, files, Gemini, a picture or a program there): GleGoo gets it, word for word, with
       all of Google's tools, and he sends it there himself; nothing leaves the phone before that */
    if (GOOGLE.test(t) && !/\b(manuals?|prirucni\w*|handbuch\w*)\b/.test(t) && !(/\b(scripts?|programs?|code|apps?|website|skript\w*|kod|aplikacij\w*|stranic\w*)\b/.test(t) && !/\b(gemini\w*|colab\w*|glegoo)\b/.test(t)) && !ASKS_GOOGLE.test(t) && can("knowledge.google")) return plan("rule", OPEN_GLEGOO.test(t) ? [step("phone.do", { "do": "open-app", app: "glegoo" })] : [step("knowledge.google", { hand: String(text).trim().slice(0, 2000) }), step("phone.do", { "do": "open-app", app: "glegoo" })]);
    var m = /^\s*(?:please |molim te |bitte )?(?:ask|pitaj|frag)(?: bei)? google(?:a|'s manuals)?[\s,:]+(?:about |for |to |za |o |nach )?(.{6,400})$/is.exec(text); if (m && can("knowledge.google")) return plan("rule", [step("knowledge.google", { question: m[1].trim() })]);
    return null;
  }
  function direct(text) {
    var google = /\n/.test(String(text)) ? null : toGoogle(text); if (google) return google;
    var known = worded(text); if (known && known.steps.every(function (s) { return /^(phone|assurance|models)\./.test(s.ask); })) return known;
    var t = plain(text), n = t.split(/\s+/).length, on = onOff(t), m;
    if (!t || n > 14 || NOTPHONE.test(t) && !/\bmodels?\b|\bmodel\w*\b/.test(t)) return null;
    if (/\b(phone|mobitel\w*)\b/.test(t) && /\b(slow|slowing|lag\w*|spor\w*|hot|vruc\w*|grije)\b/.test(t) && /^(why|zasto|what makes)\b/.test(t)) return plan("rule", [step("phone.read", { what: "all" }), step("assurance.health")]);
    if (WEIGHT.test(t)) return plan("rule", [step("phone.read", { what: "memory" }), step("phone.do", { "do": "free-memory" }), step("phone.read", { what: "memory" })]);
    var act = /\b(turn|switch|restart|reset|upali|ugasi|ukljuci|iskljuci|enable|disable|ponovno pokreni|resetiraj)\b/.test(t);
    if (act) {
      if (/\b(wi-?fi)\b/.test(t)) { if (/\b(restart|reset|ponovno|resetiraj|off and on)\b/.test(t)) return plan("rule", [step("phone.do", { "do": "wifi-restart" })]); return on ? plan("rule", [step("phone.do", { "do": "wifi-on" })]) : null; }
      if (/\b(mobile data|mobiln\w* podat\w*|cellular)\b/.test(t)) { if (/\b(restart|reset|ponovno|resetiraj|off and on)\b/.test(t)) return plan("rule", [step("phone.do", { "do": "data-restart" })]); return on ? plan("rule", [step("phone.do", { "do": "data-on" })]) : null; }
      if (/\b(airplane|flight|avionsk\w*)\b/.test(t)) return on === false ? plan("rule", [step("phone.do", { "do": "airplane-off" })]) : null;
      if (/\b(battery saver|power saving|stednj\w*)\b/.test(t)) return on === null ? null : plan("rule", [step("phone.do", { "do": "battery-saver", on: on })]);
      if (/\binternet\w*\b/.test(t)) return on === null ? null : plan("rule", [step("phone.do", { "do": "internet", on: on })]);
    }
    if ((m = /^(?:open|show|otvori) (?:the |my )?(android|phone|developer|device)(?:'s)? (?:settings|options|postavke)$/.exec(t))) return plan("rule", [step("phone.do", { "do": "open-settings", which: m[1] === "developer" ? "developer" : "settings" })]);
    if (/\bmodel\w*\b/.test(t) && can("models.state")) {
      var port = found(text, PORT)[0];
      if (port && /\b(start|run|load|pokreni|upali|ucitaj)\b/.test(t)) return plan("rule", [step("models.serve", { port: port, on: true })]);
      if (port && /\b(stop|unload|zaustavi|ugasi)\b/.test(t)) return plan("rule", [step("models.serve", { port: port, on: false })]);
      if (/\b(which|what|koji|show|list)\b.{0,20}\b(running|loaded|active|rad\w*|ucitan\w*|run)\b/.test(t)) return plan("rule", [step("models.state")]);
      return null;
    }
    if (/^(is|are) (everything|meridian|it all|the system) (ok(ay)?|fine|good|healthy|working)$|^(health|system health|zdravlje|zdravlje sustava)$|\b(check|show|read|provjeri|pokazi) (the )?(system )?(health|zdravlje)\b|^what('s| is) (wrong|broken|failing)( with meridian| in meridian)?$|^(je li )?(sve|sustav) (u redu|ok|radi)( li)?$|^sto (ne valja|ne radi)( u meridianu)?$/.test(t)) return plan("rule", [step("assurance.health")]);
    if (/^(how is|how's|kako je|how are things with) (the |my )?(phone|mobitel)( doing)?$|\b(phone|mobitel\w*) (status|state|stanje)\b|\bstanje mobitela\b/.test(t)) return plan("rule", [step("phone.read", { what: "all" })]);
    /* a reason, advice or a wish is a conversation, not a reading */
    if (/^(and |but |a |ali )?(why|how come|how (can|do|does|to|should)|what (about|if|helps)|tell me about|zasto|kako (da|mogu|radi|se)|sto ako)\b/.test(t)) return null;
    if (LESSON.test(t) && !/\b(my|this phone|moj\w*|ovog?)\b/.test(t) || !(ASKS_NOW.test(t) || n <= 2)) return null;
    var hit = TOPIC.filter(function (x) { return x[1].test(t); });
    return hit.length && hit.length <= 4 ? plan("rule", hit.map(function (x) { return step("phone.read", { what: x[0] }); })) : null;
  }

  /* code in a fence: { lang, code, rest } when it is one the Fixer can run by itself */
  function fenced(text) {
    var m = /(?<!`)```([a-z+]*)[^\n]*\n([\s\S]*?)```/i.exec(String(text)), L = { py: "python", python: "python", js: "javascript", javascript: "javascript", c: "c", cpp: "cpp", "c++": "cpp" };
    if (!m || !L[m[1].toLowerCase()] || /```/.test(String(text).replace(m[0], ""))) return null;
    return { lang: L[m[1].toLowerCase()], code: m[2], rest: String(text).replace(m[0], " ").trim() };
  }
  /* the front door's route as one ask; null when this build has no ask for it, or the request does not hold what it needs */
  function forRoute(route, text) {
    var k = "", i = {};
    if (route === "codegen" || route === "forge") { k = "build.program"; i = { task: text }; if (route === "forge") i.whole = true; }
    else if (route === "coder") { var f = found(text, PATH)[0]; if (!f) return null; k = "build.project"; i = { folder: f, task: text }; }
    else if (route === "fixer") {
      var c = fenced(text);
      if (c && can("repair.fix")) { k = "repair.fix"; i = { lang: c.lang, code: c.code }; if (/error|exception|traceback|\bfault\b/i.test(c.rest)) i.error = c.rest; }
      else { k = "repair.diagnose"; i = { error: text }; }
    }
    else if (route === "lab") { k = "lab.case"; i = { task: text }; }
    else if (route === "media") { k = /\b(diagram|dijagram|flowchart|mind ?map)\w*/i.test(text) && can("media.diagram") ? "media.diagram" : "media.make"; i = { task: text }; }
    else if (route === "web") { var u = found(text, LINK)[0]; if (!u) return null; k = "research.read"; i = { url: u }; var q = clip(String(text).replace(LINK, " "), 600); if (q) i.question = q; }
    return k && can(k) ? step(k, i) : null;
  }

  /* where a joined request is cut: "and then", "then", "; ", and "and" before a work verb */
  var VERBS = "make|draw|write|build|create|read|fix|test|run|copy|check|show|free|turn|open|start|stop|summari[sz]e|find|look|napravi|nacrtaj|napisi|napiši|procitaj|pročitaj|popravi|testiraj|pokreni|kopiraj|provjeri|pokazi|pokaži|oslobodi|ugasi|upali|otvori|sazmi|sažmi|nadi|nađi";
  var JOINT = new RegExp("\\s*(?:[,;.]?\\s+(?:and then|then|after that|afterwards|pa onda|a onda|i onda|zatim|nakon toga)\\s+(?:please\\s+)?|;\\s+|,?\\s+(?:and|i|pa|te)\\s+(?=(?:" + VERBS + ")(?![\\p{L}])))", "iu");
  var BACK = /(?<![\p{L}])(it|that|this|them|the result|the answer|ga|ih|je|to|toga|nje(ga)?|rezultat\p{L}*)(?![\p{L}])/iu;
  function parts(text) {
    if (/```|\n/.test(text)) return [String(text)];
    return String(text).split(JOINT).map(function (x) { return String(x || "").trim(); }).filter(function (x) { return x.length > 2; });
  }
  /* one part of a joined request, by the rules: its steps, or null */
  function part(text, n, pick) {
    var d = direct(text); if (d) return Promise.resolve(d.steps);
    if (n && /^(copy|kopiraj)\b/i.test(text) && BACK.test(text)) return Promise.resolve([step("phone.do", { "do": "copy" }, true)]);
    if (/^(find|look up|search|nadi|nađi|potrazi|potraži)\b.*\b(library|cards?|knowledge|knjiznic\w*|knjižnic\w*|karti\w*)\b/i.test(text)) return Promise.resolve([step("knowledge.find", { question: text })]);
    /* a part that opens with its own verb and names what it makes needs no guess */
    var own = /^(draw|sketch|animate|nacrtaj|animiraj)\b/i.test(text) ? "media" : /^(write|build|make|create|code|napi[sš]i|napravi|izradi)(?![\p{L}])/iu.test(text) && /(?<![\p{L}])(scripts?|programs?|web ?(page|site)|html page|games?|tools?|skript\p{L}*|program\p{L}*|stranic\p{L}*|igr\p{L}*)(?![\p{L}])/iu.test(text) ? "codegen" : "";
    return Promise.resolve(own ? { route: own, by: "rule" } : pick(text)).then(function (r) {
      if (!r || r.by !== "rule" && r.by !== "embed" && r.by !== "verb") return null;
      var s = forRoute(r.route, text); if (!s) return null;
      if (n && BACK.test(text) && TOOLS[s.ask].main) s.uses = true;
      return [s];
    });
  }
  /* pick: the front door's (MeridianDoor.pick) */
  function make(text, pick, single) {
    if (single) return one(text, pick, "");
    var d = worded(text) || direct(text); if (d) return Promise.resolve({ plan: d });
    var ps = parts(text);
    if (ps.length > 1 && ps.length <= MAX) {
      return ps.reduce(function (before, x, n) {
        return before.then(function (all) { return all && part(x, n, pick).then(function (s) { return s && all.concat(s.map(function (y) { if (y.uses === true) y.uses = all.length - 1; return y; })); }); });
      }, Promise.resolve([])).then(function (steps) {
        var p = steps ? plan("rule", steps) : null;
        if (p && !check(p, text)) return { plan: p };
        return byModel(text).then(function (m) { return m && m.plan ? m : one(text, pick, m && m.refused); });
      });
    }
    return one(text, pick, "");
  }
  function one(text, pick, refused) {
    return Promise.resolve(pick(text)).then(function (r) {
      if (!r || r.route === "chat") return { chat: true, pick: r, refused: refused || "" };
      var s = forRoute(r.route, text), p = s ? plan("rule", [s]) : null;
      /* several things were asked and could not be planned: a mere guess at one engine is no plan for them */
      if (refused && r.by === "words") return { pick: r, refused: refused };
      return p && !check(p, text) ? { plan: p, pick: r, refused: refused || "" } : { pick: r, refused: refused || "" };
    });
  }

  /* ---------------------------------------------------------------- 2 the model, held by a grammar */
  function offered(text) {
    return Object.keys(TOOLS).filter(function (k) {
      if (TOOLS[k].hidden || !can(k)) return false;
      return Object.keys(TOOLS[k]["in"]).every(function (f) { var K = TOOLS[k]["in"][f]; return /\?$/.test(f) || K !== "url" && K !== "path" && K !== "port" || found(text, K === "url" ? LINK : K === "path" ? PATH : PORT).length > 0; });
    });
  }
  function lit(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  /* GBNF (llama.cpp grammars/README.md): one rule for each place in the list, so a step can only link to a step before it */
  function grammar(text) {
    var tools = offered(text), out = [], n;
    out.push('root ::= "{\\"thought\\":" str ",\\"steps\\":[" s1 "]}"');
    out.push('str ::= "\\"" chr{1,240} "\\""'); out.push('chr ::= [^"\\\\\\x00-\\x1F] | "\\\\" ["\\\\/bfnrt]'); out.push('bool ::= "true" | "false"');
    function val(K) { return Array.isArray(K) ? "(" + K.map(function (v) { return lit(JSON.stringify(v)); }).join(" | ") + ")" : K === "bool" ? "bool" : K === "text" ? "str" : "(" + found(text, K === "url" ? LINK : K === "path" ? PATH : PORT).map(function (v) { return lit(JSON.stringify(v)); }).join(" | ") + ")"; }
    for (n = 1; n <= MAX; n++) {
      var alts = tools.map(function (k) {
        var T = TOOLS[k], first = true, body = "";
        Object.keys(T["in"]).forEach(function (f) {
          var id = f.replace("?", ""), K = T["in"][f], v = val(K);
          if (id === T.main && n > 1) v = "(" + v + " | " + Array.from({ length: n - 1 }, function (_, i) { return lit('"$' + (i + 1) + '"'); }).join(" | ") + ")";
          var item = lit((first ? "" : ",") + '"' + id + '":') + " " + v;
          if (/\?$/.test(f)) body += " (" + item + ")?"; else body += " " + item;
          first = false;
        });
        return lit('{"ask":"' + k + '","input":{') + body + ' "}}"';
      });
      out.push("t" + n + " ::= " + alts.join(" | "));
      out.push("s" + n + " ::= t" + n + (n < MAX ? ' ("," s' + (n + 1) + ")?" : ""));
    }
    return out.join("\n");
  }
  function prompt(text) {
    return "You plan work for a phone assistant. Write JSON: first \"thought\", one short sentence on what the request needs, then \"steps\", in the order they must run, at most " + MAX + ", as few as possible. "
      + "Each step is one tool. When a step works on what an earlier step gave, write \"$1\" for step 1, \"$2\" for step 2 as its text. Use the request's own words and nothing it does not ask for.\nTools:\n"
      + offered(text).map(function (k) { return k + "(" + Object.keys(TOOLS[k]["in"]).join(", ") + "): " + TOOLS[k].what; }).join("\n")
      + "\nExample: \"see how hot the phone is and look up in the library what helps\" -> {\"thought\":\"A reading, then a search.\",\"steps\":[{\"ask\":\"phone.read\",\"input\":{\"what\":\"temperature\"}},{\"ask\":\"knowledge.find\",\"input\":{\"question\":\"what helps when the phone is hot\"}}]}";
  }
  /* the model's words as a plan: exactly the form, or refused */
  function read(raw, text) {
    var o; try { o = JSON.parse(String(raw || "")); } catch (e) { return { refused: "the model did not write a plan" }; }
    if (!o || !Array.isArray(o.steps)) return { refused: "the model did not write a plan" };
    var p = plan("model", o.steps.map(function (s) {
      var T = s && Object.prototype.hasOwnProperty.call(TOOLS, s.ask) ? TOOLS[s.ask] : null, m; if (!T || !s.input || typeof s.input !== "object") return s;
      var i = Object.assign({}, s.input), x = Object.assign({}, s, { input: i });
      if (T.main && (m = /^\$(\d)$/.exec(String(i[T.main])))) { delete i[T.main]; x.uses = Number(m[1]) - 1; }
      return x;
    }));
    p.thought = clip(o.thought, 240);
    var why = check(p, text); return why ? { refused: why } : { plan: p };
  }
  function byModel(text) {
    if (!offered(text).length) return Promise.resolve({ refused: "no model can plan it here" });
    return W.MeridianEngines.model("agent", { messages: [{ role: "system", content: prompt(text) }, { role: "user", content: String(text).slice(0, 2000) }], temperature: 0, max_tokens: 700,
      chat_template_kwargs: { enable_thinking: false }, grammar: grammar(text) }, 60, { from: "aurora", prefix: "plan", steps: false }).then(function (r) {
      return r.ok ? read(r.words, text) : { refused: "no model answered" + (r.err ? ": " + stop1(r.err) : "") };
    });
  }

  /* ---------------------------------------------------------------- running it */
  var BAD = /^(fail|failed|refused|declined|nothing|none|unreadable|not-here|interrupted|blocked)$/, SEEN = /^(pass|done|read|partly|confirmed|found|healthy|worth-a-look|needs-you)$/;
  function outText(k, o) {
    if (!o) return "";
    var T = TOOLS[k]; try { if (T.out) return String(T.out(o) || ""); } catch (e) { }
    return String(typeof o.text === "string" && o.text || typeof o.summary === "string" && o.summary || typeof o.note === "string" && o.note || "");
  }
  var ENGINE = { phone: "Phone", assurance: "Health and Self-Test", knowledge: "Knowledge", models: "Models", run: "Run", repair: "Repair", build: "Build", lab: "Lab", media: "Media", research: "Research" };
  function run(p, o) {
    o = o || {};
    var why = check(p, o.text), id = "aurora-" + Date.now().toString(36) + "-" + (++seq), done = [], sheet = null, r = null, halted = false;
    if (why) return Promise.resolve({ ok: false, words: "I will not run this plan: " + why + ".", text: "", steps: [], run: id });
    if (now) return Promise.resolve({ ok: false, words: "I am still working on the last request. Say stop, or wait until it ends.", text: "", steps: [], run: id });
    now = { run: id, stop: function () { halted = true; E.stop(id); } };
    try { sheet = W.MeridianPage.need("steps.sheet"); r = sheet && sheet.begin ? sheet.begin("Aurora", clip(o.text || say(p), 160)) : null; } catch (e) { r = null; }
    if (r) { if (r.total) r.total(p.steps.length); if (r.onStop) r.onStop(now.stop); }
    function one(k, i, uses, title) {
      var T = TOOLS[k], input = Object.assign({}, i), sid = r ? r.step(T.kind, title) : "";
      function end(x) { if (r) r.done(sid, x.good, clip(x.good ? x.text : x.why, 600)); return x; }
      if (uses != null) {
        var got = done[uses] ? done[uses].text : "";
        if (!got.trim()) return Promise.resolve(end({ ask: k, title: title, state: "failed", verdict: "", good: false, checked: false, text: "", why: "step " + (uses + 1) + " gave no words to go on with" }));
        input[T.main] = input[T.main] && !T.only ? input[T.main] + "\n\n" + got : got;
      }
      return E.ask(k.split(".")[0], k.split(".")[1], T.input ? T.input(input) : input, { from: "aurora", run: id }).then(function (a) {
        var x = { ask: k, title: title, state: a.state, verdict: a.verdict, good: a.state === "done" && !BAD.test(a.verdict), checked: SEEN.test(a.verdict), text: outText(k, a.output), evidence: a.evidence, why: "" };
        if (!x.good) x.why = a.state === "refused" ? "the " + (ENGINE[k.split(".")[0]] || k) + " engine is not reachable from here (" + stop1(a.why) + ")" : a.state === "done" ? stop1(x.text || a.output && a.output.why || "its check said " + a.verdict) : stop1(a.why) || "it did not answer";
        return end(x);
      });
    }
    function next(n) {
      if (n >= p.steps.length || halted) return Promise.resolve();
      var s = p.steps[n], T = TOOLS[s.ask], title = T.say(s.input);
      return one(s.ask, s.input, s.uses, title).then(function (x) {
        if (x.good || x.state === "stopped" || !T.other || !can(T.other.ask) || !T.other.when(s.input)) { done.push(x); return x.good ? next(n + 1) : null; }
        var i = T.other["in"](s.input);
        return one(T.other.ask, i, null, TOOLS[T.other.ask].say(i) + " instead").then(function (y) { x.other = y; done.push(x); });
      });
    }
    return next(0).then(function () { return finish(); }, function (e) { done.push({ title: "the plan", good: false, state: "failed", text: "", why: clip(e && e.message || e, 200) }); return finish(); });
    function finish() {
      now = null;
      var last = done[done.length - 1] || null, ok = !halted && done.length === p.steps.length && !!last && last.good, res = { ok: ok, stopped: halted || !!last && last.state === "stopped", steps: done, run: id, text: "", handover: "" };
      var good = done.filter(function (x) { return x.good; }), blind = good.filter(function (x) { return !x.checked; });
      res.text = ok ? last.text : last && last.other && last.other.good ? last.other.text : "";
      if (ok && p.steps.length === 1) res.words = (last.text || "Done: " + last.title + ".") + (blind.length ? " Nothing checked this one." : "");
      else if (ok) res.words = "Done: " + good.map(function (x) { return x.title; }).join(", then ") + (blind.length ? "; not checked: " + blind.map(function (x) { return x.title; }).join(", ") : "; each step was checked") + "." + (last.text ? " " + firstOf(last.text) : "");
      else if (res.stopped) res.words = "Stopped, as you asked." + (good.length ? " Done before that: " + good.map(function (x) { return x.title; }).join(", ") + "." : " Nothing was done.");
      else {
        res.words = (p.steps.length > 1 ? "I stopped at step " + done.length + " of " + p.steps.length + ", " : "I could not ") + last.title + ": " + last.why + "." + (last.other && last.other.good ? " What I found instead: " + firstOf(last.other.text) : "") + (good.length ? " Done before it: " + good.map(function (x) { return x.title; }).join(", ") + "." : "");
        if (last.state !== "done") res.handover = TOOLS[last.ask] && TOOLS[last.ask].route || "";
      }
      if (r) r.end(ok, clip(res.words, 500));
      return res;
    }
  }
  function firstOf(t) { return String(t).split(/\n/)[0].split(/(?<=[.!?])\s+(?=[\p{Lu}])/u).slice(0, 2).join(" ").slice(0, 400); }

  W.MeridianPlan = { MAX: MAX, TOOLS: TOOLS, direct: direct, make: make, check: check, needsYes: needsYes, say: say, run: run, running: function () { return !!now; }, stop: function () { if (!now) return false; now.stop(); return true; },
    grammar: grammar, prompt: prompt, read: read, offered: offered, _parts: parts, _forRoute: forRoute, _declared: declared };
})(typeof window !== "undefined" ? window : globalThis);
