/* MEDIA_STAGE  meridian-media.js: the media engine's page, the same kind of page the Fixer and Lab have.
   One stage. A task is four steps: the task, the knowledge tree, one model job named media (Core picks the server),
   then the picture. It never names a port, a model file or a setting. It does not run the code it shows.
   A word it does not know is not drawn.
     MeridianMedia.make(kind, ask) -> { ok, kind, code, png, frames, svg, hz, note, why }
     MeridianMedia.solve(kind, ask, hooks) -> Promise of that, plus steps and cards. hooks.tree and hooks.model stand in for the page.
     MeridianMedia.html()          the page
     MeridianMedia.wire(root)      its buttons, after the page is drawn */
(function (W) {
  "use strict";
  if (W.MeridianMedia) return;
  var KINDS = ["image", "video", "audio", "graphics", "scene3d"];
  var NAMES = { image: "Image", video: "Video", audio: "Sound", graphics: "Graphic", scene3d: "3D" };
  var COLOURS = { red: [220, 60, 50], green: [40, 180, 90], blue: [60, 120, 220], white: [240, 240, 240], copper: [224, 138, 60] };
  var W0 = 48, H0 = 48, BG = [12, 12, 14, 255];

  function u8(n) { var a = new Uint8Array(n); return a; }
  function put32(a, i, n) { a[i] = (n >>> 24) & 255; a[i + 1] = (n >>> 16) & 255; a[i + 2] = (n >>> 8) & 255; a[i + 3] = n & 255; }

  var CRC = (function () {
    var t = new Uint32Array(256), n, k, c;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
    return function (bytes) {
      var x = 0xffffffff, i;
      for (i = 0; i < bytes.length; i++) x = t[(x ^ bytes[i]) & 255] ^ (x >>> 8);
      return (x ^ 0xffffffff) >>> 0;
    };
  })();
  function adler(bytes) {
    var a = 1, b = 0, i;
    for (i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; }
    return ((b << 16) | a) >>> 0;
  }
  function zlibStore(raw) {
    var out = [0x78, 0x01], i = 0, n, j, bfinal, s;
    if (!raw.length) raw = new Uint8Array(0);
    while (i < raw.length) {
      n = Math.min(65535, raw.length - i); bfinal = i + n >= raw.length ? 1 : 0;
      out.push(bfinal, n & 255, (n >> 8) & 255, (~n) & 255, ((~n) >> 8) & 255);
      for (j = 0; j < n; j++) out.push(raw[i + j]);
      i += n;
    }
    s = adler(raw); out.push((s >>> 24) & 255, (s >>> 16) & 255, (s >>> 8) & 255, s & 255);
    return Uint8Array.from(out);
  }
  function chunk(type, data) {
    var body = u8(4 + type.length + data.length + 4), i;
    put32(body, 0, data.length);
    for (i = 0; i < 4; i++) body[4 + i] = type.charCodeAt(i);
    body.set(data, 8);
    put32(body, 8 + data.length, CRC(body.subarray(4, 8 + data.length)));
    return body;
  }
  function png(px, w, h) {
    var raw = u8((w * 4 + 1) * h), y, x, o = 0, p;
    for (y = 0; y < h; y++) {
      raw[o++] = 0;
      for (x = 0; x < w; x++) { p = (y * w + x) * 4; raw[o++] = px[p]; raw[o++] = px[p + 1]; raw[o++] = px[p + 2]; raw[o++] = px[p + 3]; }
    }
    var ihdr = u8(13); put32(ihdr, 0, w); put32(ihdr, 4, h); ihdr[8] = 8; ihdr[9] = 6;
    var sig = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
    var parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", zlibStore(raw)), chunk("IEND", u8(0))];
    var n = 0, i; for (i = 0; i < parts.length; i++) n += parts[i].length;
    var all = u8(n), at = 0;
    for (i = 0; i < parts.length; i++) { all.set(parts[i], at); at += parts[i].length; }
    var s = "", j;
    for (j = 0; j < all.length; j++) s += String.fromCharCode(all[j]);
    return W.btoa(s);
  }

  function blank() {
    var px = u8(W0 * H0 * 4), i;
    for (i = 0; i < W0 * H0; i++) { px[i * 4] = BG[0]; px[i * 4 + 1] = BG[1]; px[i * 4 + 2] = BG[2]; px[i * 4 + 3] = BG[3]; }
    return px;
  }
  function dot(px, x, y, c) {
    x = x | 0; y = y | 0;
    if (x < 0 || y < 0 || x >= W0 || y >= H0) return;
    var p = (y * W0 + x) * 4; px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 255;
  }
  function disc(px, cx, cy, r, c) {
    var y, x, dy, dx;
    for (y = -r; y <= r; y++) for (x = -r; x <= r; x++) { dx = x; dy = y; if (dx * dx + dy * dy <= r * r) dot(px, cx + x, cy + y, c); }
  }
  function box(px, x0, y0, w, h, c) {
    var y, x;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) dot(px, x0 + x, y0 + y, c);
  }
  function line(px, x0, y0, x1, y1, c) {
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx - dy, n = 0;
    while (n++ < 200) {
      dot(px, x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * e;
      if (e2 > -dy) { e -= dy; x0 += sx; }
      if (e2 < dx) { e += dx; y0 += sy; }
    }
  }
  function project(x, y, z, t) {
    var c = Math.cos(t * 6.283185), s = Math.sin(t * 6.283185);
    var xr = x * c - z * s, zr = x * s + z * c, f = 2.4 / (2.4 + zr + 1.2);
    return [W0 / 2 + xr * f * 16, H0 / 2 + y * f * 16];
  }
  function paint(sc, t) {
    var px = blank(), col = sc.colour, x, i;
    if (sc.shape === "rect") box(px, 12, 14, 24, 20, col);
    else if (sc.shape === "wave") {
      var prev = null;
      for (x = 2; x < W0 - 1; x += 2) {
        var y = (H0 / 2 + Math.sin((x / W0) * 6.283185 * 3 + t * 6.283185) * 12) | 0;
        var p = [x, y]; if (prev) line(px, prev[0], prev[1], p[0], p[1], col); prev = p;
      }
    } else if (sc.shape === "box") {
      var c3 = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
      var p3 = c3.map(function (v) { return project(v[0], v[1], v[2], t); });
      var e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
      for (i = 0; i < e.length; i++) line(px, p3[e[i][0]][0] | 0, p3[e[i][0]][1] | 0, p3[e[i][1]][0] | 0, p3[e[i][1]][1] | 0, col);
    } else {
      var cx = sc.kind === "video" ? 12 + t * 24 : 24;
      disc(px, cx | 0, 24, 10, col);
    }
    return px;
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
    var sc = parse(kind, ask), code = codeOf(sc), n = kind === "video" || sc.shape === "box" ? 4 : 1, frames = [], i, t;
    for (i = 0; i < n; i++) { t = n === 1 ? 0 : i / (n - 1); frames.push(png(paint(sc, t), W0, H0)); }
    var note = "Drawn here. No model was asked, and this code was not run.";
    if (!String(ask || "").trim()) note = "Nothing was named, so this is the default mark. " + note;
    else if (sc.partial) note = "Only a shape and a colour it knows were used. The rest of the sentence was not drawn. " + note;
    return { ok: true, kind: kind, code: code, png: frames[0], frames: frames, svg: sc.kind === "graphics" ? code : "", hz: sc.hz, note: note };
  }

  function cardLine(c) { return String((c && (c.title || c.id)) || "").replace(/\s+/g, " ").trim().slice(0, 80); }
  function treeFind(ask) {
    if (W.MeridianCards && typeof W.MeridianCards.find === "function") return W.MeridianCards.find(ask, 3);
    if (W.MeridianKnowledge && typeof W.MeridianKnowledge.search === "function") {
      var r = W.MeridianKnowledge.search(ask, { limit: 3, all: true }) || [];
      return (Array.isArray(r) ? r : []).map(function (h) { return h.card || h; });
    }
    return null;
  }
  function cardsOf(ask, hooks) {
    return new Promise(function (resolve) {
      try {
        var found = hooks && hooks.tree ? hooks.tree(ask) : treeFind(ask);
        if (found == null && !(hooks && hooks.tree)) { resolve({ missing: true, cards: [] }); return; }
        Promise.resolve(found).then(function (list) {
          var cards = (Array.isArray(list) ? list : []).map(function (c) { return { id: String((c && c.id) || ""), title: cardLine(c) }; }).filter(function (c) { return c.title; }).slice(0, 3);
          resolve({ cards: cards });
        }, function () { resolve({ failed: true, cards: [] }); });
      } catch (e) { resolve({ failed: true, cards: [] }); }
    });
  }
  function splitReply(text) {
    var t = String(text || "").replace(/\r/g, "");
    var c = /CODE:\s*([\s\S]*?)(?:\nDRAW:|$)/i.exec(t);
    var d = /DRAW:\s*([^\n]*)/i.exec(t);
    var draw = d ? d[1].trim() : "";
    return { code: c ? c[1].trim() : (d ? "" : t.trim()), draw: draw, none: /^none$/i.test(draw) };
  }
  function promptFor(kind, ask, cards) {
    var s = "Kind: " + kind + "\nTask: " + String(ask || "").slice(0, 1600);
    if (cards && cards.length) s += "\nKnowledge tree:\n" + cards.map(function (c) { return "- " + c.title; }).join("\n");
    return s;
  }
  function coreAsk(user) {
    var Bus = W.MeridianBus, Work = W.MeridianWork, Data = W.MeridianData;
    if (!Bus || !Work || !Data || typeof Work.start !== "function" || typeof Bus.read !== "function") return Promise.resolve({ ok: false, why: "Core is not in this page" });
    try { if (typeof Work.available === "function" && Work.available() !== "1") return Promise.resolve({ ok: false, why: "Core is not installed, or Parallel may not use it yet" }); }
    catch (e) { return Promise.resolve({ ok: false, why: "Core is not installed, or Parallel may not use it yet" }); }
    var id = "md" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var body = { model: "local", stream: false, temperature: 0.2, max_tokens: 700, messages: [
      { role: "system", content: "You are Meridian's media engine. Reply in exactly two parts.\nCODE:\n<source for the task>\nDRAW:\n<one line of words the stage knows, or NONE>\nKnown words: red, green, blue, white, copper, circle, disk, ball, square, rect, box, cube, 3d, sine, tone, beep, wave, low, high, spin, and a number plus Hz.\nIf the task is not one of those pictures, DRAW is NONE. Do not claim a file was rendered." },
      { role: "user", content: String(user || "") }
    ]};
    var spec = JSON.stringify({ job: "media", path: "/v1/chat/completions", body: JSON.stringify(body) });
    var started; try { started = Work.start("http", id, spec); } catch (e2) { started = ""; }
    if (started !== "ok") return Promise.resolve({ ok: false, why: "Core did not take the job" });
    return new Promise(function (resolve) {
      var n = 0, t = setInterval(function () {
        var rec = null; try { var e = Bus.read("tlm.work.parallel", id); rec = e ? e.data : null; } catch (e3) { rec = null; }
        if (rec && rec.state && rec.state !== "running") {
          clearInterval(t);
          if (rec.state !== "done") { resolve({ ok: false, why: String(rec.err || "The model did not answer").slice(0, 200) }); return; }
          var text = "";
          try { var j = JSON.parse(rec.text || "{}"); var m = (((j.choices || [])[0] || {}).message) || {}; text = String(m.content || j.content || ""); }
          catch (e4) { text = String(rec.text || ""); }
          if (!text.trim()) { resolve({ ok: false, why: "The model sent an empty answer" }); return; }
          resolve({ ok: true, text: text });
          return;
        }
        if (++n > 60) { clearInterval(t); try { if (Work.cancel) Work.cancel(id); } catch (e5) { } resolve({ ok: false, why: "The model did not answer in time" }); }
      }, 700);
    });
  }
  function solve(kind, ask, hooks) {
    if (KINDS.indexOf(kind) < 0) return Promise.resolve({ ok: false, why: "not a media kind" });
    hooks = hooks || {};
    var sc = parse(kind, ask), steps = [{ name: "Task", note: sc.partial
      ? "The stage does not know this sentence. It draws only a word it knows. The model is asked for the source."
      : "Kind " + NAMES[kind] + ". The stage can draw the words it was given." }];
    return cardsOf(ask, hooks).then(function (got) {
      if (got.missing) steps.push({ name: "Knowledge tree", note: "The knowledge tree is not on this page." });
      else if (got.failed) steps.push({ name: "Knowledge tree", note: "The knowledge tree did not answer." });
      else if (!got.cards.length) steps.push({ name: "Knowledge tree", note: "The tree has nothing on this task." });
      else steps.push({ name: "Knowledge tree", note: got.cards.map(function (c) { return c.title; }).join("; ") });
      var asked;
      try { asked = hooks.model ? hooks.model(ask, got.cards) : coreAsk(promptFor(kind, ask, got.cards)); }
      catch (e) { asked = { ok: false, why: "No model answered" }; }
      return Promise.resolve(asked).then(function (ans) { return { cards: got.cards, ans: ans || { ok: false, why: "No model answered" } }; }, function () { return { cards: got.cards, ans: { ok: false, why: "No model answered" } }; });
    }).then(function (got) {
      var ans = got.ans || {}, reply = ans.ok ? splitReply(ans.text) : null;
      if (ans.ok && reply && (reply.code || reply.draw)) steps.push({ name: "Model", note: "Core's media job answered. The code is shown. The stage does not run it." });
      else steps.push({ name: "Model", note: ans.why || "No model answered. The stage draws on its own." });
      var drawnAsk = String(ask || "");
      if (reply && reply.draw && !reply.none && !parse(kind, reply.draw).partial) drawnAsk = reply.draw;
      var drawn = make(kind, drawnAsk);
      drawn.steps = steps; drawn.cards = got.cards;
      if (reply && reply.code) { drawn.code = reply.code; drawn.note = "The code is the model's. The stage did not run it. " + drawn.note; }
      if (drawnAsk !== String(ask || "")) drawn.note = "The picture follows the model's DRAW line, not the rest of the task. " + drawn.note;
      steps.push({ name: "Stage", note: drawn.note });
      return drawn;
    });
  }

  var timer = 0;
  function html() {
    var h = '<article class="plate stack" id="mediastage"><b>Media</b><p class="muted">One task, four steps: the task, the knowledge tree, one model through Core, then the picture. The stage draws only the words it knows. It does not run the code.</p>';
    h += '<div class="tools">' + KINDS.map(function (k) { return '<button type="button" class="ghost" data-media-kind="' + k + '">' + NAMES[k] + "</button>"; }).join("") + "</div>";
    h += '<textarea data-media-ask rows="3" placeholder="red circle, a spinning box, 220 Hz, or the task they gave you" aria-label="The task"></textarea>';
    h += '<div class="tools"><button type="button" class="btn" data-media-go="1">Solve</button><button type="button" class="ghost" data-media-play="1">Play the tone</button></div>';
    h += '<ol data-media-steps></ol>';
    h += '<div data-media-stage style="min-height:96px;background:#0c0c0e;border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden"></div>';
    h += '<pre data-media-code style="white-space:pre-wrap"></pre><p class="muted" data-media-note></p></article>';
    return h;
  }
  function show(root, r) {
    var stage = root.querySelector("[data-media-stage]"), code = root.querySelector("[data-media-code]"), note = root.querySelector("[data-media-note]");
    if (timer) { clearInterval(timer); timer = 0; }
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
    if (r.svg) { stage.innerHTML = r.svg; return; }
    var img = document.createElement("img"); img.alt = r.kind; img.width = 144; img.height = 144; img.style.imageRendering = "pixelated";
    img.src = "data:image/png;base64," + r.png; stage.innerHTML = ""; stage.appendChild(img);
    if (r.frames.length > 1) {
      var f = 0;
      timer = setInterval(function () { f = (f + 1) % r.frames.length; img.src = "data:image/png;base64," + r.frames[f]; }, 180);
    }
  }
  function wire(root) {
    if (!root || !root.querySelector) return;
    var box = root.querySelector("#mediastage"); if (!box) return;
    var kind = "image";
    Array.prototype.forEach.call(box.querySelectorAll("[data-media-kind]"), function (b) {
      b.onclick = function () { kind = b.getAttribute("data-media-kind"); };
    });
    var seq = 0;
    var go = box.querySelector("[data-media-go]");
    if (go) go.onclick = function () {
      var n = ++seq, ask = (box.querySelector("[data-media-ask]") || {}).value || "", note = box.querySelector("[data-media-note]");
      if (note) note.textContent = "Working.";
      solve(kind, ask).then(function (r) { if (n === seq) show(box, r); });
    };
    var play = box.querySelector("[data-media-play]");
    if (play) play.onclick = function () {
      var r = box.__media, AC = W.AudioContext || W.webkitAudioContext;
      if (!r || !r.ok) { show(box, make("audio", (box.querySelector("[data-media-ask]") || {}).value || "")); r = box.__media; }
      if (!AC) return;
      try {
        var ctx = new AC(), o = ctx.createOscillator();
        o.frequency.value = r.hz || 440; o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.4);
      } catch (e) { }
    };
  }

  W.MeridianMedia = { make: make, solve: solve, html: html, wire: wire, KINDS: KINDS };
})(typeof window === "undefined" ? globalThis : window);
