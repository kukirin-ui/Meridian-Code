/* The media engine draws the picture itself and shows the code. It does not ask a model and it does not run the code.
   node tools/check/test_stations.js media/stage */
"use strict";
const zlib = require("zlib");
const fs = require("fs");
const path = require("path");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "web", "meridian-media.js"));
require(path.join(__dirname, "..", "..", "render", "web", "meridian-render.js"));
const M = globalThis.MeridianMedia;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + x : "")); if (!c) fails++; };

function pixels(b64) {
  const buf = Buffer.from(b64, "base64");
  ok(buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71, "a real PNG");
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  let i = 8, idat = null;
  while (i < buf.length) {
    const n = buf.readUInt32BE(i), typ = buf.slice(i + 4, i + 8).toString("ascii");
    if (typ === "IDAT") idat = buf.slice(i + 8, i + 8 + n);
    i += 12 + n;
  }
  const raw = zlib.inflateSync(idat);
  function at(x, y) { const o = y * (w * 4 + 1) + 1 + x * 4; return [raw[o], raw[o + 1], raw[o + 2]]; }
  return { w: w, h: h, at: at };
}

const img = M.make("image", "red circle");
ok(img.ok && /fillCircle/.test(img.code) && /220, 60, 50/.test(img.code), "image: the code is the red disc");
const px = pixels(img.png);
ok(px.at(24, 24)[0] > 180 && px.at(24, 24)[1] < 100, "image: the centre pixel is that red", px.at(24, 24).join(","));
ok(px.at(0, 0)[0] < 30 && px.at(0, 0)[1] < 30, "image: the corner stays dark");

const vid = M.make("video", "blue circle");
ok(vid.frames.length === 4 && vid.frames[0] !== vid.frames[3], "video: four frames, and the disc moves");
ok(/t \* 24/.test(vid.code), "video: the code names the same motion");

const snd = M.make("audio", "low sine");
ok(/220/.test(snd.code) && /AudioContext/.test(snd.code), "sound: the code is a 220 Hz tone, not a file");
ok(pixels(snd.png).at(24, 24)[1] > 100, "sound: the stage draws the wave");

const g = M.make("graphics", "green square");
ok(g.svg.indexOf("<svg") === 0 && /rect /.test(g.svg) && /40, 180, 90/.test(g.svg), "graphic: the code is the SVG");
ok(pixels(g.png).at(20, 20)[1] > 140, "graphic: the stage paints that square");

const d = M.make("scene3d", "spinning box");
ok(/project\(/.test(d.code) && d.frames.length === 4 && d.frames[0] !== d.frames[2], "3D: wireframe code, and the box turns");
let lit = 0, x, y, q = pixels(d.png);
for (y = 0; y < 48; y++) for (x = 0; x < 48; x++) if (q.at(x, y)[0] > 100) lit++;
ok(lit > 20 && lit < 400, "3D: edges, not a filled square", String(lit));

ok(M.make("image", "red circle").png === img.png, "the same words give the same picture");
const odd = M.make("image", "a cathedral at dusk");
ok(odd.ok && /not drawn/.test(odd.note) && /fillCircle/.test(odd.code), "a sentence it does not know is not invented");
ok(!M.make("pdf", "x").ok, "an unknown kind is refused");

const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-media.js"), "utf8");
ok(!/8080|llama-server|\.gguf|eval\(|tlm\.work\.parallel/.test(src), "no port, no model file, the shown code is not run, and the Core wait is not copied");
ok(/MeridianEngines\.model\("media"/.test(src) && /ask\("knowledge", "find"/.test(src) && !/MeridianKnowledge|MeridianCareer/.test(src) && /MeridianEngines\.ANSWER/.test(src) && /ask\("repair", "fix"/.test(src) && /MeridianRender/.test(src), "the model job, the card text, the 64k cap, Code's run and the renderer are the ones the family already has");
ok(/8 to 2048/.test(src) && /1024 ops/.test(src) && !/8 to 320/.test(src) && /maxEdge/.test(src), "the stage uses the painter's size and mark budget, not a second 320 wall");
const page = M.html();
ok(/data-media-stage/.test(page) && /data-media-join/.test(page) && /data-media-q/.test(page) && /data-media-diagram/.test(page), "the page has a stage, a join button, a box to ask, and a diagram of the work already written");
ok(/data-media-stop/.test(page) && /signal: hooks\.signal/.test(src) && (src.match(/signal: run\.ac\.signal/g) || []).length === 2, "Solve and Ask have a Stop that ends the model's answer in Core (makeasktest runs it)");
let cancelledJob = "";
ok(/fromWork/.test(src), "Diagram uses the work lines already written, and adds none");
ok(/phbar/.test(page) && /data-media-work/.test(page), "the page uses the same bar as the phone clock");
const pickerPage = M.html();
ok(pickerPage.includes('accept="image/*,video/*,audio/wav,.obj"') && !pickerPage.includes(".blend"), "Open picker advertises only the supported photo, video, WAV and OBJ formats");

const disc = M.ready()[0];
const ready = globalThis.MeridianRender.render(disc.scene);
ok(ready.ok && pixels(ready.png).at(disc.scene.w / 2, disc.scene.h / 2)[0] > 180, "the ready disc is red in the centre");
const tone = M.ready()[1];
ok(tone.scene.audio && tone.scene.frames > 8 && tone.scene.fps >= 12, "the ready move has frames and a tone");
const reds = new Uint8Array([200, 10, 10, 255, 200, 10, 10, 255]);
ok(M.colourOf(reds, 1).join(",") === "200,10,10", "a photograph's average colour is read");
ok(/Open photograph: 20x10, average colour 200,10,10/.test(M.photoLine({ w: 20, h: 10, avg: [200, 10, 10] })), "Ask is told about the open photograph");

const sk = M.skillFor("the composite must match the light");
ok(sk && sk.id === "G-17" && /^Photo editing/.test(sk.title), "a picture question picks the photo card", sk && sk.id);
ok(M.skillFor("start the dark discard") === null, "a hint inside another word is not that word", M.skillFor("start the dark discard"));
ok(M.skillFor("nice logos").id === M.skillFor("a logo").id, "its other forms still are");
ok(M.skillFor("red circle") === null, "a plain mark is not forced onto a graphics card");
ok(M.skillFor("the sound should sit with the picture").id === "G-27", "sound, grade and captions use the video card, which already covers them");
ok(M.skillFor("what is a hologram") === null && M.skillFor("what is a hologram", { unknown: true }).id === "G-36", "a question with no named card uses G-36");

function solveTests() {
  var saved = [], ran = false, worked = [];
  return M.solve("image", "red circle", {
    tree: function () { return [{ id: "c1", title: "Colour" }]; },
    model: function (ask, cards) { ok(cards[0] && cards[0].title === "Colour", "the model is handed the card"); return { ok: true, text: "CODE:\nfillCircle(24, 24, 10);\nDRAW:\nred circle\n" }; },
    work: function (row, log) { worked = log; }
  }).then(function (r) {
    var lines = worked.map(function (w) { return w.line; }).join("\n");
    ok(worked.length && worked[worked.length - 1].pct === 100 && /Colour/.test(lines) && /caller is providing/.test(lines) && !/run\.model/.test(lines), "the bar ends at 100, names the card, and does not name a tool that was not used");
    ok(r.ok && r.steps.map(function (s) { return s.name; }).join(",") === "Task,Knowledge tree,Model,Check,Stage", "five steps, in order");
    ok(/Colour/.test(r.steps[1].note) && /media job/.test(r.steps[2].note), "the tree and the model are named in their steps");
    ok(r.code.indexOf("fillCircle(24, 24, 10);") === 0, "the shown code is the model's");
    ok(pixels(r.png).at(24, 24)[0] > 180, "the stage still painted the red disc");
    return M.solve("image", "a cathedral at dusk", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "CODE:\n/* a shader, not a file */\nDRAW:\nNONE\n" }; }
    });
  }).then(function (r) {
    ok(/nothing on this task/.test(r.steps[1].note), "an empty tree is said");
    ok(/shader/.test(r.code) && /not drawn/.test(r.note) && !/cathedral/.test(r.code), "unknown words stay undrawn; the model's source is shown");
    return M.solve("image", "a cathedral at dusk", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "CODE:\n/* x */\nDRAW:\nblue square\n" }; }
    });
  }).then(function (r) {
    ok(/DRAW line/.test(r.note) && r.code.indexOf("/* x */") === 0, "the code stays the model's");
    ok(pixels(r.png).at(20, 20)[2] > 140, "the picture is the blue square from DRAW, not a cathedral");
    return M.solve("image", "red circle");
  }).then(function (r) {
    ok(/not on this page/.test(r.steps[1].note) && /No model answered/.test(r.steps[2].note) && /fillCircle/.test(r.code), "no tree and no Core: the stage still draws");
    return M.solve("graphics", "a logo", {
      tree: function () { return { text: "How we know\nGreen is a fill.", used: ["k1"] }; },
      model: function (ask, cards) { ok(/How we know/.test(cards.text), "the model gets the card text, not only the title"); return { ok: true, text: "CODE:\n<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"10\" height=\"10\"/></svg>\nDRAW:\nNONE\n" }; },
      check: function (code) { ok(/<svg/.test(code), "the check is handed the SVG"); return { ok: true }; },
      learn: function (card) { saved.push(card); return { card: { id: "L-1" } }; },
      outcome: function (o) { saved.push(o); }
    });
  }).then(function (r) {
    ok(/SVG was checked/.test(r.steps[3].note) && /L-1/.test(r.steps[3].note), "a clean SVG is checked and saved");
    ok(saved.some(function (x) { return x.reward === 1; }) && saved.some(function (x) { return x.method && /<svg/.test(x.method); }), "a pass is an outcome and a card");
    ok(r.svg.indexOf("<svg") === 0 && !/<script/.test(r.svg), "the stage shows that SVG");
    saved.length = 0;
    return M.solve("image", "a tone", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "CODE:\nfunction tone(){ return 1; }\nDRAW:\nNONE\n" }; },
      check: function () { return { ok: false, why: "syntax" }; },
      learn: function () { saved.push("learn"); },
      outcome: function (o) { saved.push(o); }
    });
  }).then(function (r) {
    ok(/No card was saved/.test(r.steps[3].note) && saved.indexOf("learn") < 0 && saved.some(function (x) { return x.reward === 0; }), "a failed check is an outcome and not a card");
    return M.solve("image", "a red lamp on the left", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "SCENE:\n{\"w\":48,\"h\":48,\"bg\":[0,0,0],\"ops\":[{\"op\":\"disc\",\"x\":12,\"y\":24,\"r\":6,\"fill\":[220,60,50]}]}\nCODE:\n/* lamp */\nDRAW:\nNONE\n" }; }
    });
  }).then(function (r) {
    var lamp = pixels(r.png);
    ok(/Painted here/.test(r.note) && lamp.at(12, 24)[0] > 180 && lamp.at(40, 24)[0] < 30, "the model's scene is painted, and the rest of the task is not invented", lamp.at(12, 24).join(",") + " / " + lamp.at(40, 24).join(","));
    var calls = [];
    return M.solve("image", "a lamp", {
      tree: function () { return []; },
      model: function (ask, cards, extra) {
        calls.push(extra || null);
        if (!extra) return { ok: true, text: "SCENE:\n{\"w\":48,\"h\":48,\"bg\":[0,0,0],\"ops\":[{\"op\":\"glow\",\"x\":12,\"y\":24}]}\nCODE:\n/* lamp */\nDRAW:\nNONE\n" };
        return { ok: true, text: "SCENE:\n{\"w\":48,\"h\":48,\"bg\":[0,0,0],\"ops\":[{\"op\":\"disc\",\"x\":12,\"y\":24,\"r\":6,\"fill\":[240,200,60]}]}\nCODE:\n/* lamp */\nDRAW:\nNONE\n" };
      }
    }).then(function (r) {
      var names = r.steps.map(function (x) { return x.name; }).join(",");
      ok(calls.length === 2 && calls[1] && /glow|Skipped|painted nothing|names nothing/i.test(calls[1].repair), "a scene the renderer cannot paint goes back to the model once, with the renderer's words", JSON.stringify(calls));
      ok(/Repair/.test(names) && /second scene paints cleanly/.test(r.steps.filter(function (x) { return x.name === "Repair"; })[0].note) && pixels(r.png).at(12, 24)[0] > 200, "the repaired scene is the one painted, and the step says so", names);
      return M.solve("image", "grab the page", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "CODE:\nfetch('https://example.test')\nDRAW:\nNONE\n" }; },
      check: function () { ran = true; return { ok: true }; }
    });
  });
  }).then(function (r) {
    ok(!ran && /host or network access/.test(r.steps[3].note), "code that asks the network is not run");
    /* words put together at run time get past the list, so what runs is tried here for real: Node's barrier and the page's wall.js */
    const cp = require("child_process"), os = require("os"), D = fs.mkdtempSync(path.join(os.tmpdir(), "wall-")), WALL = eval(/var WALL = ([\s\S]*?), WALLED/.exec(src)[1]), CMD = /WALLED = "([^"]+)"/.exec(src)[1];
    const SLY = 'const p = []["const" + "ructor"]["const" + "ructor"]("return pro" + "cess")(), g = (n) => p.getBuiltinModule(n), t = (n, f) => { try { f(); console.log(n + " OPEN"); } catch (e) { console.log(n + " " + e.code); } };'
      + 't("file", () => g("f" + "s").readFileSync("/etc/hostname")); t("command", () => g("child" + "_pro" + "cess").execSync("id")); t("net", () => g("n" + "et").connect(9, "127.0.0.1")); t("dns", () => g("d" + "ns").lookup("example.com", () => { })); t("worker", () => new (g("worker" + "_threads").Worker)("1", { eval: true }));';
    fs.writeFileSync(path.join(D, "wall.js"), WALL); fs.writeFileSync(path.join(D, "main.js"), SLY); const sly = cp.spawnSync("sh", ["-c", CMD], { cwd: D, encoding: "utf8" }).stdout;
    ok(!/OPEN/.test(sly) && (sly.match(/ERR_ACCESS_DENIED/g) || []).length === 5, "code that gets past the list still opens no file, command, connection, name or worker", sly);
    fs.writeFileSync(path.join(D, "main.js"), "console.log([1, 2, 3].map((x) => x * 2).join())"); ok(cp.spawnSync("sh", ["-c", CMD], { cwd: D, encoding: "utf8" }).stdout === "2,4,6\n", "and code that only computes runs as before"); fs.rmSync(D, { recursive: true, force: true });
    ran = false;
    return M.solve("image", "clean up first", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "CODE:\nrequire('child_process').execSync('rm -rf ~/x'); process.exit(0)\nDRAW:\nNONE\n" }; },
      check: function () { ran = true; return { ok: true }; }
    });
  }).then(function (r) {
    ok(!ran && /host or network access/.test(r.steps[3].note), "code that asks for the system (require, child_process, process) is not run either");
    ran = false;
    return M.solve("image", "a red dot", {
      tree: function () { return []; },
      model: function () { return { ok: true, text: "CODE:\nvar c = { w: 8 }; for (var i = 0; i < c.w; i++) { Math.sin(i); }\nDRAW:\nNONE\n" }; },
      check: function () { ran = true; return { ok: true }; }
    });
  }).then(function (r) {
    ok(ran, "plain drawing code still runs");
    return M.ask("the composite must match the light", { model: function (q, skill) { ok(skill && skill.id === "G-17", "the question is handed the photo card"); return { ok: true, text: "Match the light, and say that it is a composite." }; } });
  }).then(function (r) {
    ok(r.ok && r.answer.indexOf("Match the light") === 0 && r.skill.id === "G-17", "Ask returns the answer, not a picture");
    return M.solve("pdf", "x");
  }).then(function (r) { ok(!r.ok, "solve refuses an unknown kind"); });
}

solveTests().then(function () {
  return M.openFile("shot.blend", new Uint8Array(0));
}).then(function (r) {
  ok(r && !r.ok && /Export Wavefront/.test(r.why), "openFile is the renderer's opener: a Blender file is refused");
  return M.openFile("photo.png", new Uint8Array([1, 2, 3]));
}).then(function (r) {
  ok(r && r.kind === "photo" && !r.ok && /could not be read/.test(r.why), "a photograph is named, and without the page reader nothing is invented");
  const R = globalThis.MeridianRender;
  ok(R.maxOps === 1024 && R.maxEdge === 2048 && R.budget === 96 * 1024 * 1024, "media paints through the one painter's budget");
  const hr = R.render({ w: 64, h: 24, bg: [0, 0, 0], ops: [{ op: "text", x: 1, y: 1, text: "Čćžšđ", fill: [255, 255, 255] }] });
  ok(/built-in capitals/.test(hr.note) && hr.svg.indexOf("Čćžšđ") >= 0, "with no page canvas Čćžšđ uses the built-in capitals, and the SVG keeps the letters", hr.note);
  let drawn = "", usedFont = "";
  globalThis.getComputedStyle = function () {
    return { getPropertyValue: function (p) { return p === "--mf-mono" ? "MeridianTest, sans-serif" : ""; }, fontFamily: "nope" };
  };
  globalThis.document = {
    body: {},
    createElement: function () {
      const ctx = {
        font: "", textBaseline: "", fillStyle: "",
        measureText: function (s) { return { width: Math.max(8, String(s).length * 8) }; },
        fillText: function (s) { drawn = s; usedFont = this.font; },
        getImageData: function (x, y, w, h) {
          const data = new Uint8ClampedArray(w * h * 4);
          data[0] = 255; data[3] = 255;
          return { data: data };
        }
      };
      return { getContext: function () { return ctx; } };
    }
  };
  const hrCanvas = R.render({ w: 64, h: 24, bg: [0, 0, 0], ops: [{ op: "text", x: 1, y: 1, text: "Čćžšđ", fill: [255, 255, 255] }] });
  ok(/page canvas/.test(hrCanvas.note) && drawn === "Čćžšđ" && /MeridianTest/.test(usedFont), "when a canvas exists Čćžšđ is drawn with it, and the note says so", hrCanvas.note + " | " + drawn);
  delete globalThis.document;
  delete globalThis.getComputedStyle;
  function marks(n) {
    const ops = [];
    for (let i = 0; i < n; i++) ops.push({ op: "rect", x: 0, y: 0, w: 1, h: 1, fill: [1, 1, 1] });
    return R.render({ w: 8, h: 8, ops: ops });
  }
  ok(!/Cut to 1024 marks/.test(marks(1000).note), "a thousand marks are drawn");
  const over = marks(1100);
  ok(/Cut to 1024 marks/.test(over.note) && /Not drawn: rect/.test(over.note), "1100 marks are cut to 1024 and the rest is named", over.note);
  const whole = R.render({ w: 1024, h: 1024, ops: [{ op: "rect", x: 0, y: 0, w: 4, h: 4, fill: [3, 3, 3] }] });
  const buf = Buffer.from(whole.png, "base64");
  ok(buf.readUInt32BE(16) === 1024 && buf.readUInt32BE(20) === 1024 && !/Cut to/.test(whole.note), "a 1024 picture is drawn whole", whole.note);
  const anim = R.render({ w: 1024, h: 1024, frames: 30, bg: [1, 1, 1], ops: [{ op: "rect", x: 0, y: 0, w: 2, h: 2, fill: [2, 2, 2] }] });
  ok(anim.frames.length === 24 && /Cut to 24 frames so it fits in memory/.test(anim.note), "a long animation is cut by the memory budget, and the note says so", anim.frames.length + " " + anim.note);
  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
}, function (e) { console.log("FAIL solve threw  | " + (e && e.stack || e)); process.exit(1); });
