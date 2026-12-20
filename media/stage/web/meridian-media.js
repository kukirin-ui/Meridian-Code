/* MEDIA_STAGE  meridian-media.js: the media engine's page, the same kind of page the Fixer and Lab have.
   One stage. A task asks the knowledge tree for the card text (MeridianKnowledge.forModelAsync, then learned cards),
   then one model job named media through MeridianJobs. The answer may be 65536 tokens and stops sooner when it is done.
   Core picks the server. JavaScript is loaded and run by Code's Sandbox. A failure is the Fixer's: it writes what is
   wrong, repairs, and a pass is saved. A clean SVG is checked and shown. It never names a port, a model file or a setting.
     MeridianMedia.make(kind, ask) -> { ok, kind, code, png, frames, svg, hz, note, why }
     MeridianMedia.solve(kind, ask, hooks) -> Promise of that, plus steps and cards.
     MeridianMedia.openFile(name, bytes, file) -> Promise. The file opener. A photograph comes back with its size and average colour.
     MeridianMedia.html()          the page
     MeridianMedia.wire(root)      its buttons, after the page is drawn */
(function (W) {
  "use strict";
  if (W.MeridianMedia) return;
  var KINDS = ["image", "video", "audio", "graphics", "scene3d"];
  var NAMES = { image: "Image", video: "Video", audio: "Sound", graphics: "Graphic", scene3d: "3D" };
  var COLOURS = { red: [220, 60, 50], green: [40, 180, 90], blue: [60, 120, 220], white: [240, 240, 240], copper: [224, 138, 60] };
  var W0 = 48, H0 = 48, BG = [12, 12, 14];

  /* The stage's own marks are scenes for the family's one painter (MeridianRender): no second PNG encoder, no second
     painter here. A frame is one scene, so a turning wireframe stays a wireframe. */
  function project(x, y, z, t) {
    var c = Math.cos(t * 6.283185), s = Math.sin(t * 6.283185);
    var xr = x * c - z * s, zr = x * s + z * c, f = 2.4 / (2.4 + zr + 1.2);
    return [W0 / 2 + xr * f * 16, H0 / 2 + y * f * 16];
  }
  function sceneAt(sc, t) {
    var col = sc.colour, ops = [], x, i;
    if (sc.shape === "rect") ops.push({ op: "rect", x: 12, y: 14, w: 24, h: 20, fill: col });
    else if (sc.shape === "wave") {
      var prev = null;
      for (x = 2; x < W0 - 1; x += 2) {
        var y = (H0 / 2 + Math.sin((x / W0) * 6.283185 * 3 + t * 6.283185) * 12) | 0;
        if (prev) ops.push({ op: "line", x: prev[0], y: prev[1], x2: x, y2: y, stroke: col });
        prev = [x, y];
      }
    } else if (sc.shape === "box") {
      var c3 = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
      var p3 = c3.map(function (v) { return project(v[0], v[1], v[2], t); });
      var e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
      for (i = 0; i < e.length; i++) ops.push({ op: "line", x: p3[e[i][0]][0] | 0, y: p3[e[i][0]][1] | 0, x2: p3[e[i][1]][0] | 0, y2: p3[e[i][1]][1] | 0, stroke: col });
    } else ops.push({ op: "disc", x: (sc.kind === "video" ? 12 + t * 24 : 24) | 0, y: 24, r: 10, fill: col });
    return { w: W0, h: H0, bg: BG, frames: 1, ops: ops };
  }

  function parse(kind, ask) {
    var s = String(ask || "").toLowerCase(), key = "copper", k;
    for (k in COLOURS) if (s.indexOf(k) >= 0) key = k;
    var shape = "circle";
    if (kind === "scene3d" || /\bbox\b|\bcube\b|\b3d\b/.test(s)) shape = "box";
    else if (kind === "audio" || /\bsine\b|\btone\b|\bbeep\b|\bwave\b/.test(s)) shape = "wave";
    else if (/\bsquare\b|\brect\b/.test(s)) shape = "rect";
    else if (kind === "graphics") shape = "rect";
    else if (kind === "scene3d") shape = "box";
    var hz = 440, m = s.match(/(\d{2,4})\s*hz/);
    if (s.indexOf("low") >= 0) hz = 220;
    if (s.indexOf("high") >= 0) hz = 880;
    if (m) hz = Math.max(40, Math.min(4000, Number(m[1])));
    var known = ["red", "green", "blue", "white", "copper", "circle", "disk", "ball", "square", "rect", "box", "cube", "3d", "sine", "tone", "beep", "wave", "low", "high", "hz", "spin"];
    var used = !String(ask || "").trim();
    known.forEach(function (w) { if (s.indexOf(w) >= 0) used = true; });
    return { kind: kind, ask: String(ask || ""), shape: shape, colour: COLOURS[key], colourName: key, hz: hz, partial: String(ask || "").trim() && !used };
  }

  function num(c) { return c[0] + ", " + c[1] + ", " + c[2]; }
  function codeOf(sc) {
    var c = num(sc.colour);
    if (sc.kind === "graphics") {
      var body = sc.shape === "circle"
        ? '<circle cx="24" cy="24" r="10" fill="rgb(' + c + ')"/>'
        : '<rect x="12" y="14" width="24" height="20" fill="rgb(' + c + ')"/>';
      return '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">\n  <rect width="48" height="48" fill="rgb(12, 12, 14)"/>\n  ' + body + "\n</svg>\n";
    }
    if (sc.kind === "audio") {
      return "/* a tone, not a file. " + sc.hz + " Hz. The stage draws one cycle; Play uses the Web Audio oscillator. */\n"
        + "const ctx = new AudioContext();\nconst o = ctx.createOscillator();\n"
        + "o.frequency.value = " + sc.hz + ";\no.connect(ctx.destination);\no.start(); o.stop(ctx.currentTime + 0.4);\n";
    }
    if (sc.shape === "box") {
      return "/* a wireframe box, rotated by t (0 to 1). The stage draws the same edges. It does not load a 3D engine. */\n"
        + "function project(x, y, z, t) {\n  const c = Math.cos(t * Math.PI * 2), s = Math.sin(t * Math.PI * 2);\n"
        + "  const xr = x * c - z * s, zr = x * s + z * c, f = 2.4 / (2.4 + zr + 1.2);\n  return [24 + xr * f * 16, 24 + y * f * 16];\n}\n"
        + "/* 8 corners at ±1, 12 edges, stroke rgb(" + c + ") on rgb(12, 12, 14) */\n";
    }
    if (sc.shape === "wave") {
      return "/* one cycle of a sine, drawn as a line. Frequency " + sc.hz + " Hz is for Play, not for the picture. */\n"
        + "for (let x = 2; x < 47; x += 2) {\n  const y = 24 + Math.sin((x / 48) * Math.PI * 6 + t * Math.PI * 2) * 12;\n  lineTo(x, y);\n}\n"
        + "stroke rgb(" + c + ");\n";
    }
    if (sc.shape === "rect") return "/* a " + sc.colourName + " square. The stage fills the same pixels. */\nfillRect(12, 14, 24, 20); /* rgb(" + c + ") */\n";
    var move = sc.kind === "video" ? "12 + t * 24" : "24";
    return "/* a " + sc.colourName + " disc" + (sc.kind === "video" ? ", moving with t from 0 to 1" : "") + ". The stage paints the same pixels. */\n"
      + "fillCircle(" + move + ", 24, 10); /* rgb(" + c + ") on rgb(12, 12, 14) */\n";
  }

  function make(kind, ask) {
    if (KINDS.indexOf(kind) < 0) return { ok: false, why: "not a media kind" };
    var R = W.MeridianRender;
    if (!R || typeof R.render !== "function") return { ok: false, why: "The renderer (meridian-render.js) is not on this page, so nothing was drawn." };
    var sc = parse(kind, ask), code = codeOf(sc), n = kind === "video" || sc.shape === "box" ? 4 : 1, frames = [], i, t, pic;
    for (i = 0; i < n; i++) { t = n === 1 ? 0 : i / (n - 1); pic = R.render(sceneAt(sc, t)); if (!pic.ok) return { ok: false, why: pic.why || "The renderer drew nothing." }; frames.push(pic.png); }
    var note = "Drawn here. No model was asked, and this code was not run.";
    if (!String(ask || "").trim()) note = "Nothing was named, so this is the default mark. " + note;
    else if (sc.partial) note = "Only a shape and a colour it knows were used. The rest of the sentence was not drawn. " + note;
    return { ok: true, kind: kind, code: code, png: frames[0], frames: frames, svg: sc.kind === "graphics" ? code : "", hz: sc.hz, note: note };
  }

  function cardLine(c) { return String((c && (c.title || c.id)) || "").replace(/\s+/g, " ").trim().slice(0, 80); }
  function packFrom(list) {
    if (list && !Array.isArray(list) && (list.text || list.used)) {
      var cards = (list.used || []).map(function (id) { return { id: String(id), title: String(id) }; });
      cards.text = String(list.text || "");
      return { cards: cards };
    }
    if (list == null) return { missing: true, cards: [] };
    var cards = (Array.isArray(list) ? list : []).map(function (c) { return { id: String((c && c.id) || ""), title: cardLine(c) }; }).filter(function (c) { return c.title; }).slice(0, 3);
    return { cards: cards };
  }
  function packOf(ask, hooks) {
    return new Promise(function (resolve) {
      try {
        if (hooks && hooks.tree) { Promise.resolve(hooks.tree(ask)).then(function (list) { resolve(packFrom(list)); }, function () { resolve({ failed: true, cards: [] }); }); return; }
        var KN = W.MeridianKnowledge, ML = W.MeridianLearn;
        if (!KN || (typeof KN.forModelAsync !== "function" && typeof KN.forModel !== "function")) { resolve({ missing: true, cards: [] }); return; }
        var call = typeof KN.forModelAsync === "function" ? KN.forModelAsync(ask, 0, { methods: true, brief: false }) : KN.forModel(ask, 0, { methods: true, brief: false });
        Promise.resolve(call).then(function (fm) {
          fm = fm || { text: "", used: [], noCard: true };
          var learned = "", lids = [];
          try { if (ML && typeof ML.forModel === "function") { var lc = ML.forModel(ask, 2400); if (lc && lc.used && lc.used.length) { learned = lc.text; lids = lc.used; } } } catch (e) { }
          var career = "";
          try { var CL = W.MeridianCareer, cr = CL && CL.context ? CL.context(ask, 3) : null; career = cr && cr.text ? cr.text : ""; } catch (e) { }
          var text = [fm.noCard ? "" : fm.text, learned, career ? "Career Library — profession-specific competency guidance (source status retained):\n" + career : ""].filter(Boolean).join("\n\n");
          if (!text) { resolve({ cards: [] }); return; }
          var cards = (fm.used || []).map(function (id) { var c = typeof KN.card === "function" ? KN.card(id) : null; return { id: String(id), title: cardLine(c || { id: id }) || String(id) }; });
          lids.forEach(function (id) { cards.push({ id: String(id), title: String(id) }); });
          cards.text = text;
          resolve({ cards: cards });
        }, function () { resolve({ failed: true, cards: [] }); });
      } catch (e) { resolve({ failed: true, cards: [] }); }
    });
  }
  function treeNote(got) {
    if (got.missing) return "The knowledge tree is not on this page.";
    if (got.failed) return "The knowledge tree did not answer.";
    if (!got.cards.length && !(got.cards && got.cards.text)) return "The tree has nothing on this task.";
    var titles = got.cards.map(function (c) { return c.title; }).filter(Boolean).slice(0, 3).join("; ");
    if (got.cards.text) return (titles || "Cards") + ". The card text goes to the model, sized for it.";
    return (titles || "Cards") + ".";
  }
  function splitReply(text) {
    var t = String(text || "").replace(/\r/g, "");
    var c = /CODE:\s*([\s\S]*?)(?:\nDRAW:|$)/i.exec(t);
    var d = /DRAW:\s*([^\n]*)/i.exec(t);
    var draw = d ? d[1].trim() : "";
    return { code: c ? c[1].trim() : (d ? "" : t.trim()), draw: draw, none: /^none$/i.test(draw) };
  }
  var HINTS = [
    ["pixel resolution bit depth", "G-04"],
    ["colour color palette", "G-05"],
    ["shadow form", "G-06"],
    ["raster retouch", "G-07"],
    ["vector bezier", "G-08"],
    ["jpeg compression export format", "G-09"],
    ["sketch drawing mark", "G-10"],
    ["typography font lettering", "G-11"],
    ["icon symbol", "G-12"],
    ["logo", "G-13"],
    ["pattern ornament texture", "G-14"],
    ["composition hierarchy", "G-15"],
    ["illustration illustrate", "G-16"],
    ["photo photograph composite compositing exposure lens camera", "G-17"],
    ["diagram infographic chart", "G-18"],
    ["storyboard concept", "G-19"],
    ["print editorial", "G-20"],
    ["interface button screen", "G-21"],
    ["design token", "G-22"],
    ["brand identity", "G-23"],
    ["slide presentation", "G-24"],
    ["poster advert campaign", "G-25"],
    ["motion animation animate easing keyframe", "G-26"],
    ["video movie clip edit sound audio sync loudness mix voice grade grading codec fps caption subtitle timeline aspect colour color", "G-27"],
    ["3d mesh blender sculpt model", "G-28"],
    ["render shader lighting", "G-29"],
    ["game realtime", "G-30"],
    ["generative", "G-31"],
    ["vr ar spatial", "G-32"],
    ["generation generate", "G-33"],
    ["pipeline", "G-34"],
    ["copyright originality reference", "G-35"]
  ];
  var STOP = { the: 1, and: 1, with: 1, from: 1, that: 1, this: 1, into: 1, your: 1, for: 1 };
  function skillFor(ask, opt) {
    var cards = W.SKILL_CARDS || {}, s = String(ask || "").toLowerCase(), best = "", score = 0, i, words, n, id, title;
    function hit(words, id) {
      var n = 0, w;
      for (w = 0; w < words.length; w++) if (words[w] && s.indexOf(words[w]) >= 0) n += words[w].indexOf(" ") >= 0 ? 2 : 1;
      if (n > score) { score = n; best = id; }
    }
    for (i = 0; i < HINTS.length; i++) hit(HINTS[i][0].split(" "), HINTS[i][1]);
    for (id in cards) if (/^G-\d\d$/.test(id) && cards[id] && cards[id].title) hit(String(cards[id].title).toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 3 && !STOP[w]; }), id);
    if (!best || score < 1) {
      var unk = opt && opt.unknown && cards["G-36"] && cards["G-36"].body;
      if (!unk) return null;
      return { id: "G-36", title: cards["G-36"].title || "Entering an unknown visual category", body: String(cards["G-36"].body), unknown: true };
    }
    title = (cards[best] && cards[best].title) || best;
    return { id: best, title: title, body: cards[best] && cards[best].body ? String(cards[best].body) : "" };
  }
  function skillBlock(ask, skill) {
    var s = skill || skillFor(ask);
    if (!s) return "";
    return "\n\nGraphics card " + s.id + " " + s.title + "." + (s.body ? "\n" + s.body.slice(0, 1800) : "\nThe card text is not on this page.");
  }
  function promptFor(kind, ask, cards, examples) {
    var s = "Kind: " + kind + "\nTask: " + String(ask || "").slice(0, 1600);
    if (cards && cards.text) s += "\n\n" + String(cards.text).slice(0, 8000);
    else if (cards && cards.length) s += "\nKnowledge tree:\n" + cards.map(function (c) { return "- " + c.title; }).join("\n");
    if (examples) s += "\n\nWorked examples from earlier passes:\n" + examples;
    return s + skillBlock(ask);
  }
  /* an answer's words (MeridianJobs.words: the message's content without a model's thinking), the family's one reader */
  function textOf(raw) {
    if (W.MeridianJobs && typeof W.MeridianJobs.words === "function") return W.MeridianJobs.words(raw);
    try { var j = JSON.parse(raw || "{}"); var m = (((j.choices || [])[0] || {}).message) || {}; return String(m.content || j.content || ""); } catch (e) { return String(raw || ""); }
  }
  /* Model code runs in Termux with no network wall and no filesystem jail, so code that asks for the network or the
     system is refused before it runs: the network (fetch, XMLHttpRequest, WebSocket, EventSource, Node's http, net,
     tls, dns), modules (require, import), the process and its globals, and code built at run time (eval, Function,
     .constructor). A deny list, not an OS boundary (engineering/intelligence-system-architecture). */
  var HOST_ACCESS = /(?:\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\b(?:require|import)\b|\b(?:process|global|globalThis|module|exports|arguments|Buffer|__dirname|__filename)\b|\beval\s*\(|\bFunction\s*\(|\.constructor\b|\[\s*['"]constructor['"]\s*\]|\b(?:http|https|net|tls|dgram|dns|http2|undici|child_process|worker_threads|vm)\s*\.)/;
  function checkTool(code, hooks) {
    var kind = classify(code);
    if (!String(code || "").trim()) return "Nothing to check.";
    if (HOST_ACCESS.test(code)) return "Not run. It asks for host or network access, and there is no wall.";
    if (hooks && hooks.check) return "The caller is checking the " + (kind || "text") + ".";
    if (kind === "javascript") return "Tool: MeridianCodegen.runCode. The Sandbox loads main.js.";
    if (kind === "svg" || kind === "svg-bad") return "Tool: MeridianSandbox.run. The checker looks for one svg and no script.";
    return "Not JavaScript or SVG, so it was not checked.";
  }
  function cancelJob(id) {
    var J = W.MeridianJobs;
    if (!id || !J || typeof J.cancel !== "function") return false;
    try { J.cancel(String(id)); return true; } catch (e) { return false; }
  }
  function coreAsk(user, system, onRunning, onStart, onEnd) {
    var J = W.MeridianJobs;
    if (!J || typeof J.model !== "function") return Promise.resolve({ ok: false, why: "Core is not in this page" });
    var capN = typeof J.cap === "function" ? J.cap() : 65536;   /* the family ceiling (meridian-jobs.js); the model stops sooner when done */
    var body = { model: "local", stream: false, temperature: 0.2, max_tokens: capN, messages: [
      { role: "system", content: system || "You are Meridian's media engine. Reply in three parts.\nSCENE:\n<one JSON object, or {}>\nCODE:\n<source for the task>\nDRAW:\n<one line of words the stage knows, or NONE>\nThe renderer paints only the scene. It does not invent the rest.\nScene: {\"w\":96,\"h\":96,\"bg\":[12,12,14],\"frames\":1,\"ops\":[],\"audio\":{\"seconds\":0.4,\"tracks\":[{\"wave\":\"sine\",\"hz\":220,\"gain\":0.4}]}}\nOps: rect {op,x,y,w,h,fill} disc {op,x,y,r,fill} line {op,x,y,x2,y2,stroke} poly {op,pts:[[x,y]],fill} text {op,x,y,text,fill} grad {op,from,to} box3d {op,fill,spin} mesh {op,verts:[[x,y,z]],faces:[[a,b,c]],fill}.\nfill, from, to and bg are [r,g,b]. w and h are 8 to 2048. At most 1024 ops; the rest are named and not drawn. Frames are cut when w*h*4*frames would pass 96 MB, then the size, and the note says what was cut. A number may be [from, to] and moves across the frames. audio seconds is up to 600. wave is sine, square, saw or noise.\nDRAW words, only when SCENE is {}: red, green, blue, white, copper, circle, disk, ball, square, rect, box, cube, 3d, sine, tone, beep, wave, low, high, spin, and a number plus Hz.\nIf you cannot name the task with those ops, SCENE is {} and DRAW is NONE." },
      { role: "user", content: String(user || "") }
    ]};
    var told = false;
    return J.model("media", "/v1/chat/completions", body, { prefix: "md", onStart: onStart, onEnd: onEnd, onProgress: function () { if (told || !onRunning) return; told = true; onRunning(); } }).then(function (r) {
      if (!r || !r.ok) return { ok: false, why: String((r && r.err) || "The model did not answer").slice(0, 200) };
      var text = textOf(r.text);
      return text.trim() ? { ok: true, text: text } : { ok: false, why: "The model sent an empty answer" };
    }, function () { return { ok: false, why: "The model did not answer" }; });
  }
  function ask(question, hooks) {
    var q = String(question || "").trim(), skill = skillFor(q, { unknown: true });
    if (!q) return Promise.resolve({ ok: false, why: "Nothing was asked.", skill: null, work: [] });
    hooks = hooks || {};
    var wk = workStart(hooks, q);
    wk.tell(20, skill && skill.unknown ? "No named card matched. " + skill.id + " " + skill.title + " is the card for a kind this list does not name." : skill && skill.body ? "Graphics card " + skill.id + " " + skill.title + "." : skill ? "Graphics card " + skill.id + " matched. Its text is not on this page." : "No graphics card matched this question.");
    wk.tell(40, hooks.model ? "The caller is answering. Core's job was not used." : "Waiting on Core. Tool: MeridianJobs.model, job media.");
    var asked;
    try { asked = hooks.model ? hooks.model(q, skill) : coreAsk(q + skillBlock(q, skill), "Answer in plain words. If a graphics card is attached, use it and name its id. Do not claim a file or a picture was made. If you do not know, say so.", function () { wk.tell(40, "Core's media job is running. No text yet."); }, function (id) { if (hooks.onJobStart) hooks.onJobStart(id); }, function (id) { if (hooks.onJobEnd) hooks.onJobEnd(id); }); }
    catch (e) { asked = { ok: false, why: "No model answered" }; }
    return Promise.resolve(asked).then(function (ans) {
      if (typeof hooks.cancelled === "function" && hooks.cancelled()) { wk.tell(100, "Stopped.", false); return { ok: false, why: "Stopped.", skill: skill, work: wk.log }; }
      ans = ans || {};
      if (!ans.ok) { wk.tell(100, ans.why || "No answer.", false); return { ok: false, why: ans.why || "No answer.", skill: skill, work: wk.log }; }
      var text = String(ans.text || "");
      if (text.charAt(0) === "{") { var t = textOf(text); if (t) text = t; }
      text = text.trim();
      wk.tell(100, text ? "Answered." : "The model sent an empty answer.", !!text);
      return text ? { ok: true, answer: text, skill: skill, work: wk.log } : { ok: false, why: "The model sent an empty answer", skill: skill, work: wk.log };
    }, function () { wk.tell(100, "No model answered.", false); return { ok: false, why: "No model answered", skill: skill, work: wk.log }; });
  }
  var SVG_CHECK = "var fs=require(\"fs\");var t=fs.readFileSync(\"pic.svg\",\"utf8\");"
    + "function bad(s){if(!/^(\\s*<\\?xml[^>]*>\\s*)?<svg[\\s>]/i.test(s))return 1;if(/<script|foreignObject|javascript:|on[a-z]+\\s*=/i.test(s))return 1;return (s.match(/<svg/gi)||[]).length!==1;}"
    + "if(bad(t)){console.log(\"FAIL\");process.exit(1);}console.log(\"OK\");\n";
  function classify(code) {
    var t = String(code || "").trim();
    if (!t) return "";
    if (/^(?:\s*<\?xml[^>]*>\s*)?<svg[\s>]/i.test(t)) return /<script|foreignObject|javascript:|on[a-z]+\s*=/i.test(t) || (t.match(/<svg/gi) || []).length !== 1 ? "svg-bad" : "svg";
    if (/^(?:function |const |let |var |class |import |export )\b/m.test(t) || /=>/.test(t)) return "javascript";
    return "";
  }
  function checkCode(code, hooks, ask) {
    var kind = classify(code);
    if (!String(code || "").trim()) return Promise.resolve({ ran: false, why: "No model code to check." });
    if (HOST_ACCESS.test(code)) return Promise.resolve({ ran: true, ok: false, kind: "javascript", net: true, why: "It asks for host or network access. There is no wall, so it was not run." });
    if (!kind) return Promise.resolve({ ran: false, why: "Not JavaScript or SVG, so it was not checked." });
    if (kind === "svg-bad") return Promise.resolve({ ran: true, ok: false, kind: "svg", why: "The SVG has a script or more than one picture." });
    if (hooks && hooks.check) {
      try { return Promise.resolve(hooks.check(code, kind)).then(function (r) { return r && r.ok != null ? { ran: true, ok: !!r.ok, kind: kind, why: r.why || "" } : { ran: true, ok: false, kind: kind, why: "The check did not answer." }; }, function () { return { ran: true, ok: false, kind: kind, why: "The check did not answer." }; }); }
      catch (e) { return Promise.resolve({ ran: true, ok: false, kind: kind, why: "The check did not answer." }); }
    }
    if (kind === "javascript") {
      var CG = W.MeridianCodegen;
      if (!CG || typeof CG.runCode !== "function") return Promise.resolve({ ran: false, kind: kind, why: "The code engine is not on this page, so it was not run." });
      return Promise.resolve(CG.runCode("javascript", [{ path: "main.js", text: code }], String(ask || ""), { cmd: "node main.js", timeoutS: 15, rounds: 3, isTest: /$^/, goal: "It must run to the end. Change only main.js." })).then(function (r) {
        r = r || {};
        var file = (r.files || []).filter(function (f) { return f.path === "main.js"; })[0];
        return { ran: true, ok: !!r.ok, kind: kind, why: r.why || "", saved: r.saved || "", code: file && file.text ? file.text : code, attempts: r.attempts || 0, by: r.by || "", engine: true };
      }, function () { return { ran: true, ok: false, kind: kind, why: "The code engine did not answer.", engine: true }; });
    }
    var S = W.MeridianSandbox;
    if (!S || typeof S.run !== "function") return Promise.resolve({ ran: false, kind: kind, why: "The Sandbox is not on this page." });
    return Promise.resolve(S.run({ lang: "javascript", files: [{ path: "main.js", text: SVG_CHECK }, { path: "pic.svg", text: code }], build: "", cmd: "node main.js", timeoutS: 15, memMB: 256 })).then(function (r) {
      var ok = !!(r && r.ok && r.exit === 0);
      return { ran: true, ok: ok, kind: kind, why: ok ? "" : String((r && (r.err || r.error)) || "the check failed").slice(0, 160) };
    }, function () { return { ran: true, ok: false, kind: kind, why: "The Sandbox did not answer." }; });
  }
  function remember(pass, kind, code, ask, why, hooks) {
    var evidence = (pass ? "sandbox: SVG checked, no script" : "sandbox check failed: " + (why || "")).slice(0, 200);
    var out = { learner: "parallel", action: "media:check", ctx: kind, reward: pass ? 1 : 0, evidence: evidence };
    try { if (hooks.outcome) hooks.outcome(out); else if (W.MeridianMind && typeof W.MeridianMind.outcome === "function") W.MeridianMind.outcome(out); } catch (e) { }
    if (!pass) return "";
    var card = { title: String(ask || kind).replace(/\s+/g, " ").trim().slice(0, 120) || kind, intent: String(ask || kind).slice(0, 600), method: String(code).slice(0, 6000), context: kind, category: "media", from: "model", confirm: true };
    var saved = "";
    try {
      var lr = hooks.learn ? hooks.learn(card) : (W.MeridianLearn && typeof W.MeridianLearn.save === "function" ? W.MeridianLearn.save(card) : null);
      if (lr && lr.card && lr.card.id) saved = lr.card.id;
    } catch (e2) { }
    if (kind === "javascript" && !hooks.learn && W.MeridianSandbox && typeof W.MeridianSandbox.episode === "function") {
      try { var ep = W.MeridianSandbox.episode("javascript", String(ask || ""), String(code).slice(0, 6000), evidence, "media"); if (ep && ep.ok && ep.id) saved = saved ? saved + ", " + ep.id : ep.id; } catch (e3) { }
    }
    return saved;
  }
  function takeScene(text) {
    if (!/SCENE\s*:/i.test(String(text || "")) && !/^\s*\{/.test(String(text || ""))) return null;
    var R = W.MeridianRender;
    if (!R || typeof R.sceneOf !== "function" || typeof R.render !== "function") return { missing: true };
    return R.sceneOf(text);
  }
  /* what keeps a scene from painting as given: refused outright, painted nothing, or ops skipped (the renderer's words) */
  function sceneTrouble(w) {
    if (!w || w.missing) return "";
    if (w.bad) return w.why || "the scene is not a JSON object the renderer reads";
    if (!w.scene) return "";
    var p = W.MeridianRender.render(w.scene);
    if (!p.ok) return p.why || "the renderer painted nothing";
    var m = /Skipped: [^.]*\./.exec(String(p.note || ""));
    return m ? m[0] : "";
  }
  function checkNote(c, saved) {
    if (!c.ran) return c.why;
    if (c.engine) {
      if (!c.ok) return "Loaded in the Sandbox. It failed" + (c.attempts ? " (" + c.attempts + " runs)" : "") + ": " + (c.why || "no detail") + " No card was saved.";
      return "Loaded in the Sandbox. It ran" + (c.by ? " after a repair (" + c.by + ")" : "") + "." + (saved ? " Saved " + saved + "." : "");
    }
    if (!c.ok) return (c.why || "The check failed.") + " No card was saved.";
    var what = c.kind === "svg" ? "The SVG was checked in the Sandbox (one picture, no script) and shown." : "Checked.";
    return saved ? what + " Saved " + saved + "." : what;
  }
  /* each line is also a step in the family's steps sheet (MeridianSteps); 100 ends the run there, ok unless told otherwise */
  function workStart(hooks, title) {
    var log = [], st = null;
    try { st = W.MeridianPage && MeridianPage.need("steps.sheet") ? MeridianPage.need("steps.sheet").begin("Media", title || "") : null; } catch (e) { st = null; }
    function tell(pct, line, ok) {
      log.push({ pct: pct, line: line });
      if (hooks && hooks.work) { try { hooks.work(log[log.length - 1], log); } catch (e) { } }
      if (st) { try { if (pct >= 100) st.end(ok !== false, line); else st.note(line, "", true, /^Tool:/.test(line) ? "tool" : /^Waiting on Core/.test(line) ? "core" : "note"); } catch (e) { } }
    }
    return { log: log, tell: tell };
  }
  function treeTool(hooks) {
    if (hooks && hooks.tree) return "The caller is providing the cards. MeridianKnowledge was not asked.";
    var KN = W.MeridianKnowledge, name = KN && typeof KN.forModelAsync === "function" ? "MeridianKnowledge.forModelAsync" : "MeridianKnowledge.forModel";
    return "Tool: " + name + ". Learned cards, if any: MeridianLearn.forModel.";
  }
  function solve(kind, ask, hooks) {
    if (KINDS.indexOf(kind) < 0) return Promise.resolve({ ok: false, why: "not a media kind" });
    hooks = hooks || {};
    var wk = workStart(hooks, (NAMES[kind] || kind) + ": " + String(ask || "").slice(0, 120));
    function stopped() { try { return typeof hooks.cancelled === "function" && hooks.cancelled(); } catch (e) { return false; } }
    function stoppedResult(cards) { wk.tell(100, "Stopped.", false); return { ok: false, why: "Stopped.", steps: steps, cards: cards || [], work: wk.log }; }
    var sc = parse(kind, ask), steps = [{ name: "Task", note: sc.partial
      ? "The stage does not know this sentence. It draws only a word it knows. The model is asked for the source."
      : "Kind " + NAMES[kind] + ". The stage can draw the words it was given." }];
    wk.tell(15, "Task. Kind " + (NAMES[kind] || kind) + ".");
    wk.tell(20, "Looking up cards. " + treeTool(hooks));
    /* proven scenes from earlier passes: the nearest two, as worked examples */
    var examples = "";
    try {
      var Lib = W.MeridianLibrary;
      if (Lib && typeof Lib.search === "function") {
        var found = Lib.search(String(ask || ""), { kinds: ["scene"], limit: 2 });
        if (found && found.hits && found.hits.length) examples = found.hits.slice(0, 2).map(function (h) { var json = h.scene && typeof h.scene === "string" && h.scene.trim().startsWith("{") ? h.scene : (h.text || h.body || ""); return "Worked example (" + (h.kind || "scene") + "): " + String(json).slice(0, 800); }).join("\n");
      }
    } catch (e) { }
    return packOf(ask, hooks).then(function (got) {
      if (stopped()) return { stopped: true, result: stoppedResult(got.cards) };
      steps.push({ name: "Knowledge tree", note: treeNote(got) });
      wk.tell(35, treeNote(got));
      var skill = skillFor(ask);
      if (skill && !got.cards.length && !(got.cards && got.cards.text)) steps[steps.length - 1].note = treeNote(got) + " Graphics card " + skill.id + " " + skill.title + " is used with the task.";
      wk.tell(45, skill && skill.body ? "Graphics card " + skill.id + " " + skill.title + ". Its text goes with the task." : skill ? "Graphics card " + skill.id + " matched, but its text is not on this page." : "No graphics card matched this task.");
      wk.tell(50, hooks.model ? "The caller is answering. Core's job was not used." : "Waiting on Core. Tool: MeridianJobs.model, job media.");
      var asked;
      try { asked = hooks.model ? hooks.model(ask, got.cards) : coreAsk(promptFor(kind, ask, got.cards, examples), "", function () { wk.tell(50, "Core's media job is running. No text yet."); }, function (id) { if (hooks.onJobStart) hooks.onJobStart(id); }, function (id) { if (hooks.onJobEnd) hooks.onJobEnd(id); }); }
      catch (e) { asked = { ok: false, why: "No model answered" }; }
      return Promise.resolve(asked).then(function (ans) { return stopped() ? { stopped: true, result: stoppedResult(got.cards) } : { cards: got.cards, ans: ans || { ok: false, why: "No model answered" } }; }, function () { return stopped() ? { stopped: true, result: stoppedResult(got.cards) } : { cards: got.cards, ans: { ok: false, why: "No model answered" } }; });
    }).then(function (got) {
      if (got && got.stopped) return got.result;
      var ans = got.ans || {}, reply = ans.ok ? splitReply(ans.text) : null;
      wk.tell(65, ans.ok ? "The answer came back." : (ans.why || "No answer."));
      if (ans.ok && reply && (reply.code || reply.draw)) steps.push({ name: "Model", note: "Core's media job answered." + (skillFor(ask) ? " Graphics card " + skillFor(ask).id + "." : "") + " The code is shown." });
      else steps.push({ name: "Model", note: ans.why || "No model answered. The stage draws on its own." });
      var code = reply && reply.code ? reply.code : "";
      wk.tell(70, checkTool(code, hooks));
      return checkCode(code, hooks, ask).then(function (c) {
        var shown = c.code || code;
        var saved = c.engine ? (c.saved || "") : (c.ran ? remember(!!c.ok, c.kind, shown, ask, c.why, hooks) : "");
        steps.push({ name: "Check", note: checkNote(c, saved) });
        wk.tell(85, checkNote(c, saved));
        var drawnAsk = String(ask || "");
        if (reply && reply.draw && !reply.none && !parse(kind, reply.draw).partial) drawnAsk = reply.draw;
        var drawn = make(kind, drawnAsk);
        drawn.steps = steps; drawn.cards = got.cards;
        if (shown) { drawn.code = shown; drawn.note = "The code is the model's" + (c.by ? ", after the repair" : "") + ". " + drawn.note; }
        if (c.ok && c.kind === "svg" && classify(shown) === "svg") { drawn.svg = shown; drawn.note = "The picture is the checked SVG. " + drawn.note; }
        var sceneWrap = (ans.ok && takeScene(ans.text)) || takeScene(String(ask || ""));
        /* the renderer is the model's tool: what it could not paint goes back to the model once, in the renderer's own
           words, and the second scene is used only if it paints cleanly (the Fixer's way: say why, repair, check again) */
        var trouble = sceneTrouble(sceneWrap);
        var again = ans.ok && trouble ? (function () {
          wk.tell(88, "The renderer said: " + trouble + " Asking the model once more with those words. " + (hooks.model ? "The caller is answering." : "Tool: MeridianJobs.model, job media."));
          var fix = "\n\nYour last SCENE could not be painted as given. The renderer said: " + trouble + "\nReply again in the same three parts. Use only the listed ops and fields.";
          var a2;
          try { a2 = hooks.model ? hooks.model(ask, got.cards, { repair: trouble }) : coreAsk(promptFor(kind, ask, got.cards) + fix, "", null, function (id) { if (hooks.onJobStart) hooks.onJobStart(id); }, function (id) { if (hooks.onJobEnd) hooks.onJobEnd(id); }); } catch (e) { a2 = { ok: false, why: "No model answered" }; }
          return Promise.resolve(a2).then(function (r2) {
            var w2 = r2 && r2.ok ? takeScene(r2.text) : null, t2 = sceneTrouble(w2);
            if (w2 && w2.scene && !t2) { steps.push({ name: "Repair", note: "The renderer refused the first scene (" + trouble + "). The model's second scene paints cleanly and is used." }); return w2; }
            steps.push({ name: "Repair", note: "The renderer refused the first scene (" + trouble + "). The second try " + (r2 && r2.ok ? (t2 ? "also failed: " + t2 : "had no scene") : "got no answer: " + ((r2 && r2.why) || "no model")) + ". The first is kept as far as it paints." });
            return sceneWrap;
          }, function () { return sceneWrap; });
        })() : Promise.resolve(sceneWrap);
        return again.then(function (sceneWrap) {
          if (stopped()) return stoppedResult(got.cards);
          if (sceneWrap && sceneWrap.scene) {
            var painted = W.MeridianRender.render(sceneWrap.scene);
            if (painted.ok) {
              drawn.png = painted.png; drawn.frames = painted.frames; drawn.wav = painted.wav || ""; drawn.rendered = true; drawn.svg = "";
              if (painted.hz) drawn.hz = painted.hz;
              if (!shown) drawn.code = painted.code;
              /* check the result against the task's words, no model */
              var chk = W.MeridianRender.checkAgainst && W.MeridianRender.checkAgainst(ask, sceneWrap.scene, painted);
              if (chk && !chk.ok) { drawn.rendered = false; drawn.note = "Check failed: " + chk.why + ". " + painted.note; steps.push({ name: "Check", note: chk.why }); }
              else drawn.note = painted.note + " The rest of the task was not invented. " + (shown ? "The code is the model's. " : "");
            } else drawn.note = painted.why + " " + drawn.note;
          } else if (sceneWrap && sceneWrap.bad) drawn.note = sceneWrap.why + " " + drawn.note;
          else if (sceneWrap && sceneWrap.missing) drawn.note = "A scene was given, and the renderer is not on this page. " + drawn.note;
          if (drawnAsk !== String(ask || "") && !(sceneWrap && sceneWrap.scene)) drawn.note = "The picture follows the model's DRAW line, not the rest of the task. " + drawn.note;
          steps.push({ name: "Stage", note: drawn.note });
          if (drawn.rendered) wk.tell(100, "Painted. Tool: MeridianRender.");
          else if (drawn.svg) wk.tell(100, "The checked SVG is on the stage. MeridianRender was not used.");
          else wk.tell(100, "Drawn from the words this stage knows, as the stage's own scene. Tool: MeridianRender.");
          drawn.work = wk.log;
          desk(drawn);
          /* a pass (painted, nothing skipped, check passed) becomes one scene card */
          if (drawn.rendered && drawn.ok !== false) {
            try {
              var L = W.MeridianLibrary;
              if (L && typeof L.put === "function") var sceneJson = (sceneWrap && sceneWrap.scene) ? JSON.stringify(sceneWrap.scene) : "";
              L.put({ kind: "scene", text: String(ask || "").slice(0, 500), scene: sceneJson, kindName: kind, proof: "painted clean, JavaScript check passed" });
            } catch (e) { }
          }
          return drawn;
        });
      });
    });
  }

  function desk(drawn) {
    var A = W.MeridianFixAudit;
    if (!A || typeof A.record !== "function" || !W.localStorage) return;
    try { A.record({ kind: "media", ok: !!(drawn && (drawn.rendered || drawn.ok)), sound: !!(drawn && drawn.wav), frames: drawn && drawn.frames ? drawn.frames.length : 0 }); } catch (e) { }
  }
  var DEMOS = [
    { name: "Disc", kind: "image", scene: { w: 96, h: 96, bg: [12, 12, 14], ops: [{ op: "disc", x: 48, y: 48, r: 28, fill: [220, 60, 50] }] } },
    { name: "Move + tone", kind: "video", scene: { w: 96, h: 48, frames: 8, bg: [8, 8, 10], ops: [{ op: "disc", x: [12, 84], y: 24, r: 8, fill: [244, 239, 232] }], audio: { seconds: 0.8, tracks: [{ wave: "sine", hz: 220, gain: 0.4 }] } } },
    { name: "Cube", kind: "scene3d", scene: { w: 96, h: 96, frames: 6, bg: [12, 12, 14], ops: [{ op: "box3d", fill: [224, 138, 60], spin: [0, 1.2] }] } },
    { name: "Title", kind: "graphic", scene: { w: 160, h: 48, bg: [16, 14, 12], ops: [{ op: "text", x: 8, y: 18, text: "MEDIA", fill: [244, 239, 232] }] } }
  ];
  function colourOf(bytes, step) {
    var rs = 0, gs = 0, bs = 0, n = 0, i;
    step = step || 16;
    for (i = 0; i + 2 < bytes.length; i += 4 * step) { rs += bytes[i]; gs += bytes[i + 1]; bs += bytes[i + 2]; n++; }
    return n ? [rs / n | 0, gs / n | 0, bs / n | 0] : null;
  }
  function photoLine(photo) {
    if (!photo || !photo.w) return "";
    return "Open photograph: " + photo.w + "x" + photo.h + (photo.avg ? ", average colour " + photo.avg.join(",") : "") + ". ";
  }
  var timer = 0, clip = null;
  /* a task Aurora's front door sent here: it waits in the task box until the owner taps Solve */
  var sent = "";
  function prefill(text) { sent = String(text || "").slice(0, 4000); }
  function html() {
    var h = '<article class="plate stack" id="mediastage"><b>Media</b><p class="muted">Tap a ready picture, or write the task. Ask is a question about what is open.</p>';
    h += '<div class="tools" data-media-demos>' + DEMOS.map(function (d) { return '<button type="button" class="ghost" data-media-demo="' + d.name + '">' + d.name + "</button>"; }).join("") + "</div>";
    h += '<div class="tools">' + KINDS.map(function (k) { return '<button type="button" class="ghost" data-media-kind="' + k + '">' + NAMES[k] + "</button>"; }).join("") + "</div>";
    h += '<textarea data-media-ask rows="3" placeholder="red circle, a spinning box, 220 Hz, or the task they gave you" aria-label="The task">' + String(sent).replace(/&/g, "&amp;").replace(/</g, "&lt;") + '</textarea>';
    h += '<div class="tools"><button type="button" class="btn" data-media-go="1">Solve</button><button type="button" class="ghost" data-media-stop="1" hidden>Stop</button><button type="button" class="ghost" data-media-play="1">Play the tone</button><button type="button" class="ghost" data-media-join="1" aria-pressed="false">With sound</button><button type="button" class="ghost" data-media-diagram="1">Diagram</button><label class="ghost">Open<input data-media-file type="file" accept="image/*,video/*,audio/wav,.obj" style="position:absolute;width:1px;height:1px;opacity:0"></label></div>';
    h += '<textarea data-media-q rows="2" placeholder="Ask about the picture, the light, the edit" aria-label="A question"></textarea>';
    h += '<div class="tools"><button type="button" class="ghost" data-media-question="1">Ask</button></div><p data-media-answer></p>';
    h += '<i class="phbar" data-media-bar style="height:4px;border-radius:2px;background:rgba(127,127,127,.25);overflow:hidden;display:block;margin:8px 0"><b data-media-pct style="display:block;height:100%;width:0%;background:currentColor;opacity:.6"></b></i>';
    h += '<p class="muted" data-media-work style="white-space:pre-wrap"></p>';
    h += '<ol data-media-steps></ol>';
    h += '<div data-media-stage style="min-height:180px;background:#0c0c0e;border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden"></div>';
    h += '<div data-media-frames style="display:flex;gap:4px;overflow:auto"></div>';
    h += '<pre data-media-code style="white-space:pre-wrap"></pre><p class="muted" data-media-note></p></article>';
    return h;
  }
  function showWork(root, log) {
    if (!root || !root.querySelector) return;
    var t = root.querySelector("[data-media-work]"), b = root.querySelector("[data-media-pct]");
    if (!log || !log.length) { if (t) t.textContent = ""; if (b) b.style.width = "0%"; return; }
    if (t) t.textContent = log.map(function (row) { return row.pct + "%  " + row.line; }).join("\n");
    if (b) b.style.width = Math.max(0, Math.min(100, log[log.length - 1].pct || 0)) + "%";
  }
  function show(root, r) {
    var stage = root.querySelector("[data-media-stage]"), code = root.querySelector("[data-media-code]"), note = root.querySelector("[data-media-note]");
    if (timer) { (W.cancelAnimationFrame || clearTimeout)(timer); timer = 0; }
    if (clip) { try { clip.pause(); } catch (e0) { } clip = null; }
    showWork(root, r && r.work);
    if (!r || !r.ok) { if (note) note.textContent = r && r.why ? r.why : "nothing shown"; return; }
    if (code) code.textContent = r.code;
    if (note) note.textContent = r.note;
    var list = root.querySelector("[data-media-steps]");
    if (list) {
      list.textContent = "";
      (r.steps || []).forEach(function (s) { var li = document.createElement("li"); li.textContent = s.name + ": " + s.note; list.appendChild(li); });
    }
    root.__media = r;
    if (!stage) return;
    if (r.videoUrl) {
      var vid = document.createElement("video"); vid.controls = true; vid.loop = true; vid.muted = !root.__join; vid.src = r.videoUrl; vid.style.maxWidth = "100%";
      stage.innerHTML = ""; stage.appendChild(vid); if (root.__join) { try { vid.play(); } catch (e1) { } }
      return;
    }
    if (r.svg && !r.rendered) { stage.innerHTML = r.svg; return; }
    if (!r.png) { stage.textContent = ""; return; }
    var img = document.createElement("img"); img.alt = r.kind; img.style.width = "240px"; img.style.height = "auto"; img.style.imageRendering = r.photo ? "auto" : "pixelated";
    img.src = "data:image/png;base64," + r.png; stage.innerHTML = ""; stage.appendChild(img);
    var strip = root.querySelector("[data-media-frames]");
    if (strip) {
      strip.textContent = "";
      if (r.frames && r.frames.length > 1) r.frames.forEach(function (fr, i) {
        var thumb = document.createElement("img"); thumb.alt = "frame " + (i + 1); thumb.width = 48; thumb.height = 48; thumb.style.imageRendering = "pixelated";
        thumb.src = "data:image/png;base64," + fr; strip.appendChild(thumb);
      });
    }
    if (r.frames && r.frames.length > 1) {
      var f = 0, gap = 180, last = 0;
      if (root.__join && r.wav && typeof W.Audio === "function") {
        try { clip = new W.Audio("data:audio/wav;base64," + r.wav); clip.play(); if (clip.duration && isFinite(clip.duration)) gap = Math.max(40, (clip.duration * 1000) / r.frames.length); } catch (e2) { }
      }
      var raf = W.requestAnimationFrame || function (fn) { return setTimeout(function () { fn(Date.now()); }, 16); };
      function frame(now) {
        timer = 0;
        if (!last) last = now;
        else if (now - last >= gap) { last = now; f = (f + 1) % r.frames.length; img.src = "data:image/png;base64," + r.frames[f]; }
        timer = raf(frame);
      }
      timer = raf(frame);
    }
  }
  function b64bytes(bytes) {
    var s = "", i, n = 4096, k, row;
    for (i = 0; i < bytes.length; i += n) { row = ""; for (k = i; k < bytes.length && k < i + n; k++) row += String.fromCharCode(bytes[k]); s += row; }
    return W.btoa(s);
  }
  function decodePhoto(file, done) {
    if (typeof document === "undefined" || typeof W.Image !== "function" || file == null || file === "") { done(null); return; }
    var url, own = false;
    if (typeof file === "string") url = file;
    else {
      try { url = (W.URL || W.webkitURL).createObjectURL(file); own = true; }
      catch (e0) { done(null); return; }
    }
    var img = new W.Image();
    img.onload = function () {
      var edge = (W.MeridianRender && W.MeridianRender.maxEdge) || 2048;
      var w = Math.max(8, Math.min(edge, img.naturalWidth || img.width || 8)), h = Math.max(8, Math.min(edge, img.naturalHeight || img.height || 8));
      var c = document.createElement("canvas"); c.width = w; c.height = h;
      var g = c.getContext && c.getContext("2d");
      if (!g) { done(null); return; }
      g.drawImage(img, 0, 0, w, h);
      if (own) { try { (W.URL || W.webkitURL).revokeObjectURL(url); } catch (e1) { } }
      var d = g.getImageData(0, 0, w, h).data;
      done({ w: w, h: h, rgba: b64bytes(d), avg: colourOf(d, 32) });
    };
    img.onerror = function () { if (own) { try { (W.URL || W.webkitURL).revokeObjectURL(url); } catch (e2) { } } done(null); };
    img.src = url;
  }
  /* One opener. The page paints what this returns. Chat asks it for the facts and does not paint a second time. */
  function openFile(name, bytes, file) {
    return new Promise(function (resolve) {
      var R = W.MeridianRender;
      if (!R || typeof R.openFile !== "function") { resolve({ ok: false, why: "The renderer is not on this page." }); return; }
      var opened = R.openFile(name, bytes) || {};
      if (opened.kind !== "photo") { resolve(opened); return; }
      decodePhoto(file, function (photo) {
        if (!photo) { resolve({ ok: false, kind: "photo", why: "The photograph could not be read on this page." }); return; }
        resolve({ ok: true, kind: "photo", w: photo.w, h: photo.h, avg: photo.avg, rgba: photo.rgba, line: photoLine(photo) });
      });
    });
  }
  function openBytes(box, file, bytes) {
    var R = W.MeridianRender, log = [{ pct: 10, line: "Read " + file.name + "." }];
    function add(pct, line) { log.push({ pct: pct, line: line }); showWork(box, log); }
    openFile(file.name, bytes, file).then(function (opened) {
      opened = opened || {};
      if (opened.kind === "blend" || (!opened.ok && opened.kind !== "photo" && opened.kind !== "mesh" && opened.kind !== "audio" && opened.kind !== "video")) {
        add(30, "Tool: MeridianRender.openFile. " + (opened.why || "The file was not opened."));
        show(box, { ok: false, why: opened.why || "The file was not opened.", work: log });
        return;
      }
      if (opened.kind === "mesh" && opened.scene) {
        add(40, "Tool: MeridianRender.openFile. An OBJ mesh.");
        add(70, "Painting the mesh. Tool: MeridianRender.");
        var pic = R.render(opened.scene); pic.kind = "scene3d"; pic.rendered = !!pic.ok; pic.note = (pic.note || "") + " From " + file.name + ".";
        add(pic.ok ? 100 : 70, pic.ok ? "Painted." : (pic.why || "Nothing was painted."));
        pic.work = log; show(box, pic); return;
      }
      if (opened.kind === "audio" && opened.ok) {
        add(100, "Tool: MeridianRender.openFile. A WAV, " + (Math.round((opened.seconds || 0) * 10) / 10) + " s.");
        show(box, { ok: true, kind: "audio", code: "/* " + file.name + " */\n", png: "", frames: [], wav: opened.wav, hz: opened.hz || 440, rendered: true, work: log, note: "Opened a WAV, " + (Math.round((opened.seconds || 0) * 10) / 10) + " s." });
        return;
      }
      if (opened.kind === "video" && opened.ok && (W.URL || W.webkitURL)) {
        add(100, "Tool: MeridianRender.openFile. A movie container" + (opened.seconds ? ", " + (Math.round(opened.seconds * 10) / 10) + " s" : "") + (opened.sound ? ", with a sound track" : ", no sound track found") + ". The page plays it. The pictures were not decoded here.");
        var url = (W.URL || W.webkitURL).createObjectURL(file);
        show(box, { ok: true, kind: "video", code: "/* " + file.name + " */\n", png: "", frames: [], videoUrl: url, wav: "", rendered: true, work: log, note: "Opened a movie" + (opened.seconds ? ", " + (Math.round(opened.seconds * 10) / 10) + " s" : "") + (opened.sound ? ", with a sound track" : ", no sound track found") + ". With sound plays the picture and the sound together. No new movie file is written." });
        return;
      }
      if (opened.kind === "photo") {
        add(40, "Tool: MeridianRender.openFile. Named as a photograph. Decoding with the page image reader.");
        if (!opened.ok) { add(40, "The photograph could not be read on this page."); show(box, { ok: false, why: "The photograph could not be read on this page.", work: log }); return; }
        add(70, "Measured. " + (opened.line || "") + "Tool: colourOf.");
        add(85, "Painting. Tool: MeridianRender. The photograph is underneath.");
        var painted = R.render({ w: opened.w, h: opened.h, photo: opened, ops: [] });
        painted.kind = "image"; painted.rendered = !!painted.ok; painted.photo = true; painted.note = (painted.note || "") + " " + (opened.line || "") + "From " + file.name + ".";
        add(painted.ok ? 100 : 85, painted.ok ? "Shown." : (painted.why || "Nothing was painted."));
        box.__photo = { w: opened.w, h: opened.h, avg: opened.avg };
        painted.work = log;
        show(box, painted);
        return;
      }
      add(30, opened.why || "The file was not opened.");
      show(box, { ok: false, why: opened.why || "The file was not opened.", work: log });
    });
  }
  function wire(root) {
    if (!root || !root.querySelector) return;
    var box = root.querySelector("#mediastage"); if (!box) return;
    var kind = "image";
    Array.prototype.forEach.call(box.querySelectorAll("[data-media-kind]"), function (b) {
      b.onclick = function () { kind = b.getAttribute("data-media-kind"); };
    });
    Array.prototype.forEach.call(box.querySelectorAll("[data-media-demo]"), function (b) {
      b.onclick = function () {
        if (activeRun) return;
        var name = b.getAttribute("data-media-demo"), d = null, i, R = W.MeridianRender, join = box.querySelector("[data-media-join]");
        for (i = 0; i < DEMOS.length; i++) if (DEMOS[i].name === name) d = DEMOS[i];
        if (!d || !R || typeof R.render !== "function") return;
        var log = [{ pct: 30, line: "Ready picture " + d.name + ". No model was asked." }, { pct: 70, line: "Painting. Tool: MeridianRender." }];
        showWork(box, log);
        kind = d.kind;
        box.__join = !!(d.scene && d.scene.audio);
        if (join) join.setAttribute("aria-pressed", box.__join ? "true" : "false");
        var pic = R.render(d.scene);
        log.push({ pct: pic.ok ? 100 : 70, line: pic.ok ? "Painted" + (pic.frames && pic.frames.length > 1 ? ", " + pic.frames.length + " frames" : "") + (pic.wav ? ", and a WAV" : "") + "." : (pic.why || "Nothing was painted.") });
        pic.kind = d.kind; pic.rendered = !!pic.ok; pic.work = log;
        pic.steps = [{ name: "Ready", note: "Painted here from a stored scene. No model was asked." }];
        show(box, pic);
      };
    });
    var seq = 0, activeRun = null;
    var stopButton = box.querySelector("[data-media-stop]");
    function updateStop() {
      if (!stopButton) return;
      var visible = !!(activeRun && (activeRun.waitingForModel || activeRun.jobId));
      stopButton.hidden = !visible;
      stopButton.disabled = !!(activeRun && activeRun.cancelled);
      stopButton.textContent = activeRun && activeRun.cancelled ? "Stopping…" : "Stop";
    }
    function beginRun() {
      if (activeRun) return null;
      activeRun = { jobId: null, cancelled: false, waitingForModel: true };
      updateStop();
      return activeRun;
    }
    function onJobStart(run, id) {
      if (activeRun !== run || run.cancelled) { cancelJob(id); return; }
      run.waitingForModel = false;
      run.jobId = id;
      updateStop();
    }
    function onJobEnd(run, id) {
      if (run.jobId === id) run.jobId = null;
      run.waitingForModel = false;
      updateStop();
    }
    function finishRun(run) {
      if (activeRun === run) activeRun = null;
      updateStop();
    }
    if (stopButton) stopButton.onclick = function () {
      if (!activeRun || activeRun.cancelled) return;
      activeRun.cancelled = true;
      if (activeRun.jobId) cancelJob(activeRun.jobId);
      updateStop();
      var note = box.querySelector("[data-media-note]");
      if (note) note.textContent = "Stopping the active Core media job…";
    };
    var go = box.querySelector("[data-media-go]");
    if (go) go.onclick = function () {
      var run = beginRun();
      if (!run) return;
      var n = ++seq, ask = (box.querySelector("[data-media-ask]") || {}).value || "", note = box.querySelector("[data-media-note]");
      sent = "";
      if (note) note.textContent = "Working.";
      showWork(box, [{ pct: 15, line: "Task. Kind " + (NAMES[kind] || kind) + "." }]);
      solve(kind, ask, {
        work: function (row, log) { showWork(box, log); },
        cancelled: function () { return run.cancelled; },
        onJobStart: function (id) { onJobStart(run, id); },
        onJobEnd: function (id) { onJobEnd(run, id); }
      }).then(function (r) { if (activeRun !== run) return; finishRun(run); if (n === seq) show(box, r); });
    };
    var play = box.querySelector("[data-media-play]");
    if (play) play.onclick = function () {
      var r = box.__media, AC = W.AudioContext || W.webkitAudioContext;
      if (!r || !r.ok) { show(box, make("audio", (box.querySelector("[data-media-ask]") || {}).value || "")); r = box.__media; }
      if (box.__join && ((r.frames && r.frames.length > 1) || r.videoUrl)) { show(box, r); return; }
      if (r.wav && typeof W.Audio === "function") { try { var alone = new W.Audio("data:audio/wav;base64," + r.wav); alone.play(); return; } catch (e0) { } }
      try {
        var ctx = new AC(), o = ctx.createOscillator();
        o.frequency.value = r.hz || 440; o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.4);
      } catch (e) { }
    };
    var join = box.querySelector("[data-media-join]");
    if (join) join.onclick = function () { box.__join = !box.__join; join.setAttribute("aria-pressed", box.__join ? "true" : "false"); if (box.__media) show(box, box.__media); };
    var file = box.querySelector("[data-media-file]");
    if (file) file.onchange = function () {
      if (activeRun) return;
      var f = file.files && file.files[0]; if (!f) return;
      showWork(box, [{ pct: 10, line: "Reading " + f.name + "." }]);
      var reader = new W.FileReader();
      reader.onload = function () { openBytes(box, f, new Uint8Array(reader.result)); };
      reader.readAsArrayBuffer(f);
    };
    var question = box.querySelector("[data-media-question]");
    if (question) question.onclick = function () {
      var run = beginRun();
      if (!run) return;
      var q = (box.querySelector("[data-media-q]") || {}).value || "", ans = box.querySelector("[data-media-answer]");
      if (ans) ans.textContent = "Asking.";
      ask(photoLine(box.__photo) + q, {
        work: function (row, log) { showWork(box, log); },
        cancelled: function () { return run.cancelled; },
        onJobStart: function (id) { onJobStart(run, id); },
        onJobEnd: function (id) { onJobEnd(run, id); }
      }).then(function (r) {
        if (activeRun !== run) return;
        finishRun(run);
        if (!ans) return;
        if (!r || !r.ok) { ans.textContent = r && r.why ? r.why : "No answer."; return; }
        ans.textContent = (r.skill ? r.skill.id + " · " + r.skill.title + "\n" : "") + r.answer;
      });
    };
    var diagram = box.querySelector("[data-media-diagram]");
    if (diagram) diagram.onclick = function () {
      var Dg = W.MeridianDiagram;
      if (!Dg || typeof Dg.open !== "function") return;
      var work = box.__media && box.__media.work;
      Dg.open(work && Dg.fromWork ? Dg.fromWork(work) : null);
    };
  }

  W.MeridianMedia = { prefill: prefill, make: make, solve: solve, ask: ask, cancel: cancelJob, skillFor: skillFor, ready: function () { return DEMOS; }, colourOf: colourOf, photoLine: photoLine, openFile: openFile, html: html, wire: wire, KINDS: KINDS };
})(typeof window === "undefined" ? globalThis : window);
