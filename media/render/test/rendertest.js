/* The renderer paints a scene and nothing else. The same scene is the same picture. A painted result is checked against
   the task's own words with no model (checkAgainst).
   node tools/check/test_stations.js media/render */
"use strict";
const zlib = require("zlib");
const path = require("path");
globalThis.window = globalThis;
require(path.join(__dirname, "..", "web", "meridian-render.js"));
const R = globalThis.MeridianRender;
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

const disc = R.render({ w: 48, h: 48, bg: [12, 12, 14], ops: [{ op: "disc", x: 24, y: 24, r: 8, fill: [220, 60, 50] }] });
ok(disc.ok, "a disc renders");
const dpx = pixels(disc.png);
ok(dpx.at(24, 24)[0] > 180 && dpx.at(24, 24)[1] < 90, "the disc centre is red", dpx.at(24, 24).join(","));
ok(dpx.at(0, 0)[0] < 30, "the corner stays the background");

const g = R.render({ w: 32, h: 32, ops: [{ op: "grad", from: [220, 0, 0], to: [0, 0, 220] }] });
const gpx = pixels(g.png);
ok(gpx.at(0, 0)[0] > 180 && gpx.at(0, 31)[2] > 180, "a gradient goes from red to blue", gpx.at(0, 0).join(",") + " -> " + gpx.at(0, 31).join(","));

const tx = R.render({ w: 32, h: 16, bg: [0, 0, 0], ops: [{ op: "text", x: 2, y: 2, text: "A", fill: [255, 255, 255] }] });
const tpx = pixels(tx.png);
ok(tpx.at(3, 2)[0] > 200 && tpx.at(2, 2)[0] === 0, "the letter A is drawn from the font, not a blob", tpx.at(3, 2).join(",") + " / " + tpx.at(2, 2).join(","));

const poly = R.render({ w: 48, h: 48, bg: [0, 0, 0], ops: [{ op: "poly", pts: [[8, 40], [24, 8], [40, 40]], fill: [40, 180, 90] }] });
const ppx = pixels(poly.png);
ok(ppx.at(24, 24)[1] > 140 && ppx.at(2, 2)[1] === 0, "a polygon fills its inside only");

const solid = R.render({ w: 64, h: 64, bg: [0, 0, 0], frames: 2, ops: [{ op: "box3d", fill: [224, 138, 60], spin: [0, 0.1] }] });
const s0 = pixels(solid.frames[0]), s1 = pixels(solid.frames[1]);
ok(s0.at(32, 32)[0] > 40 && solid.frames[0] !== solid.frames[1], "a lit solid is painted, and a turn changes the frame", s0.at(32, 32).join(","));
{ /* the light stands still: a cube turned by a quarter looks the same again. It fills the picture and stays inside it, however large its numbers are */
  const q = R.render({ w: 64, h: 64, bg: [0, 0, 0], frames: 2, ops: [{ op: "box3d", fill: [224, 138, 60], spin: [0, 0.25] }] }); ok(q.frames[0] === q.frames[1], "a quarter turn of a cube under a light that stands still");
  const V = [[-90, -90, -90], [90, -90, -90], [90, 90, -90], [-90, 90, -90], [-90, -90, 90], [90, -90, 90], [90, 90, 90], [-90, 90, 90]], F = [[4, 5, 6], [4, 6, 7], [1, 0, 3], [1, 3, 2], [0, 4, 7], [0, 7, 3], [5, 1, 2], [5, 2, 6], [3, 7, 6], [3, 6, 2], [0, 1, 5], [0, 5, 4]];
  const m = R.render({ w: 128, h: 128, bg: [0, 0, 0], frames: 9, fps: 12, ops: [{ op: "mesh", verts: V, faces: F, fill: [224, 138, 60], spin: [0, 0.2] }] }); let least = 1, edge = 0;
  m.frames.forEach((f) => { const p = pixels(f); let n = 0; for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (p.at(x, y)[0] > 0) { n++; if (!x || !y || x === 127 || y === 127) edge++; } least = Math.min(least, n / 16384); });
  ok(least > 0.25 && edge === 0 && m.fps === 12 && m.w === 128, "a solid of any size fills at least a quarter of the picture and never leaves it", least + " " + edge); }

const depth = R.render({ w: 48, h: 48, bg: [0, 0, 0], ops: [
  { op: "mesh", fill: [0, 0, 220], verts: [[-2, -2, 2], [2, -2, 2], [2, 2, 2], [-2, 2, 2]], faces: [[0, 1, 2], [0, 2, 3]] },
  { op: "mesh", fill: [220, 0, 0], verts: [[-2, -2, 0], [2, -2, 0], [2, 2, 0], [-2, 2, 0]], faces: [[0, 1, 2], [0, 2, 3]] }
] });
const zpx = pixels(depth.png);
ok(zpx.at(24, 24)[0] > zpx.at(24, 24)[2], "the nearer face covers the farther one", zpx.at(24, 24).join(","));

const mov = R.render({ w: 80, h: 24, bg: [0, 0, 0], frames: 4, ops: [{ op: "disc", x: [8, 70], y: 12, r: 4, fill: [255, 255, 255] }] });
ok(mov.frames.length === 4 && mov.frames[0] !== mov.frames[3], "a video is four frames and the disc moves");
ok(pixels(mov.frames[0]).at(8, 12)[0] > 200 && pixels(mov.frames[3]).at(70, 12)[0] > 200, "the disc is where the scene put it");

const snd = R.render({ w: 32, h: 16, ops: [], audio: { seconds: 0.1, tracks: [{ wave: "sine", hz: 220, gain: 0.8 }] } });
ok(snd.ok && snd.hz === 220 && snd.wav, "a tone is a WAV, not a comment");
const wav = Buffer.from(snd.wav, "base64");
ok(wav.slice(0, 4).toString() === "RIFF" && wav.slice(8, 12).toString() === "WAVE", "the WAV header is real");
let peak = 0, i;
for (i = 44; i < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
ok(peak > 1000, "the sine is not silence", String(peak));

const svg = R.render({ w: 40, h: 40, ops: [{ op: "disc", x: 20, y: 20, r: 6, fill: [1, 2, 3] }] });
ok(/<circle /.test(svg.svg) && !/<script/i.test(svg.svg) && (svg.svg.match(/<svg/gi) || []).length === 1, "an SVG is one picture and has no script");

const skip = R.render({ w: 16, h: 16, ops: [{ op: "camera" }, { op: "disc", x: 8, y: 8, r: 3, fill: [255, 0, 0] }] });
ok(skip.ok && /Skipped: camera/.test(skip.note) && pixels(skip.png).at(8, 8)[0] > 200, "an unknown operation is named and not drawn");

const wide = R.render({ w: 9999, h: 8, ops: [{ op: "rect", x: 0, y: 0, w: 4, h: 4, fill: [1, 1, 1] }] });
ok(pixels(wide.png).w === 2048 && /Cut to 2048x8\./.test(wide.note), "a picture wider than 2048 is cut down, and the note says the size", wide.note);

ok(R.render({ ops: [] }).ok === false, "a scene with nothing to paint is refused");
ok(R.sceneOf("hello") === null, "prose is not a scene");
ok(R.sceneOf("SCENE: {").bad, "a broken scene is refused");
const again = R.render({ w: 24, h: 24, ops: [{ op: "rect", x: 2, y: 2, w: 8, h: 8, fill: [9, 8, 7] }] });
ok(again.png === R.render({ w: 24, h: 24, ops: [{ op: "rect", x: 2, y: 2, w: 8, h: 8, fill: [9, 8, 7] }] }).png, "the same scene is the same picture");

const many = R.render({ w: 8, h: 8, frames: 12, ops: [{ op: "rect", x: 0, y: 0, w: 2, h: 2, fill: [9, 9, 9] }] });
ok(many.frames.length === 12, "twelve frames are kept");
const big = R.render({ w: 160, h: 160, frames: 200, bg: [1, 1, 1], ops: [{ op: "rect", x: 0, y: 0, w: 2, h: 2, fill: [2, 2, 2] }] });
ok(big.frames.length === 200 && !/memory/.test(big.note), "two hundred small frames fit in the budget", String(big.frames.length));

const long = R.render({ w: 8, h: 8, ops: [], audio: { seconds: 3, tracks: [{ wave: "sine", hz: 110, gain: 0.2 }] } });
const wb = Buffer.from(long.wav, "base64");
ok(wb.length > 44 + 22050 * 2 * 2, "three seconds of sound is not cut to two", String(wb.length));
const heard = R.openFile("tone.wav", new Uint8Array(wb));
ok(heard.kind === "audio" && heard.seconds > 2.5 && heard.seconds < 3.5, "a WAV opens as sound", String(heard.seconds));

const rgba = Buffer.alloc(8 * 8 * 4);
for (let p = 0; p < 64; p++) { rgba[p * 4 + 1] = 180; rgba[p * 4 + 3] = 255; }
const photo = R.render({ w: 8, h: 8, photo: { w: 8, h: 8, rgba: rgba.toString("base64") }, ops: [{ op: "rect", x: 0, y: 0, w: 2, h: 2, fill: [220, 0, 0] }] });
const pp = pixels(photo.png);
ok(pp.at(0, 0)[0] > 180 && pp.at(6, 6)[1] > 140, "a photograph stays, and a shape is painted on it", pp.at(0, 0).join(",") + " / " + pp.at(6, 6).join(","));

const mesh = R.openFile("tri.obj", new TextEncoder().encode("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"));
ok(mesh.kind === "mesh" && mesh.scene.ops[0].faces.length === 1 && R.render(mesh.scene).ok, "an OBJ mesh from an export is read and painted");
const blend = new Uint8Array(12); Buffer.from("BLENDER-test").copy(blend);
ok(/Export Wavefront/.test(R.openFile("shot.blend", blend).why), "a Blender file is refused and the export is named");

function be(n) { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }
function box(type, payload) { return Buffer.concat([be(8 + payload.length), Buffer.from(type), payload]); }
const mv = Buffer.alloc(20); mv.writeUInt32BE(1000, 12); mv.writeUInt32BE(5000, 16);
const hv = Buffer.alloc(12); hv.write("vide", 8);
const hs = Buffer.alloc(12); hs.write("soun", 8);
const movie = Buffer.concat([box("ftyp", Buffer.from("isom")), box("moov", Buffer.concat([box("mvhd", mv), box("trak", box("mdia", box("hdlr", hv))), box("trak", box("mdia", box("hdlr", hs)))]))]);
const opened = R.openFile("clip.mp4", new Uint8Array(movie));
ok(opened.kind === "video" && opened.seconds === 5 && opened.picture && opened.sound, "an mp4 is opened: length, picture, sound", JSON.stringify({ s: opened.seconds, p: opened.picture, a: opened.sound }));

ok(/built-in capitals/.test(tx.note), "with no page canvas the note says the built-in capitals drew the letter", tx.note);
const hr = R.render({ w: 80, h: 24, bg: [0, 0, 0], ops: [{ op: "text", x: 1, y: 1, text: "Čćžšđ", fill: [255, 255, 255] }] });
ok(/built-in capitals/.test(hr.note) && hr.svg.indexOf("Čćžšđ") >= 0, "Čćžšđ uses the fallback in node, and the SVG keeps the letters", hr.note);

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
    return { width: 0, height: 0, getContext: function () { return ctx; } };
  }
};
const hrCanvas = R.render({ w: 80, h: 24, bg: [0, 0, 0], ops: [{ op: "text", x: 1, y: 1, text: "Čćžšđ", fill: [255, 255, 255] }] });
ok(/page canvas/.test(hrCanvas.note) && /theme/.test(hrCanvas.note) && drawn === "Čćžšđ" && /MeridianTest/.test(usedFont) && hrCanvas.svg.indexOf("Čćžšđ") >= 0, "Čćžšđ is drawn by the page canvas in the theme font, and the note says so", hrCanvas.note + " | " + usedFont + " | " + drawn);
delete globalThis.document;
delete globalThis.getComputedStyle;

function rects(n) {
  const ops = [];
  for (let i = 0; i < n; i++) ops.push({ op: "rect", x: 0, y: 0, w: 1, h: 1, fill: [1, 1, 1] });
  return R.render({ w: 8, h: 8, ops: ops });
}
const thousand = rects(1000);
ok(thousand.ok && !/Cut to 1024 marks/.test(thousand.note), "a thousand marks are drawn");
const over = rects(1100);
ok(over.ok && /Cut to 1024 marks/.test(over.note) && /Not drawn: rect/.test(over.note), "1100 marks are cut to 1024 and the rest is named", over.note);

const whole = R.render({ w: 1024, h: 1024, ops: [{ op: "rect", x: 0, y: 0, w: 8, h: 8, fill: [3, 3, 3] }] });
const wh = pixels(whole.png);
ok(wh.w === 1024 && wh.h === 1024 && !/memory/.test(whole.note) && !/Cut to/.test(whole.note), "a 1024 picture is drawn whole", whole.note);

const anim = R.render({ w: 1024, h: 1024, frames: 30, bg: [1, 1, 1], ops: [{ op: "rect", x: 0, y: 0, w: 2, h: 2, fill: [2, 2, 2] }] });
ok(anim.frames.length === 24 && /Cut to 24 frames so it fits in memory/.test(anim.note), "a long animation is cut by the memory budget, and the note says so", anim.frames.length + " " + anim.note);

/* a text's size: the built-in capitals scale by whole steps; the SVG says the size */
{
  const small = R.render({ w: 80, h: 40, bg: [0, 0, 0], ops: [{ op: "text", x: 0, y: 0, text: "I", fill: [255, 255, 255] }] });
  const big = R.render({ w: 80, h: 40, bg: [0, 0, 0], ops: [{ op: "text", x: 0, y: 0, text: "I", fill: [255, 255, 255], size: 36 }] });
  ok(small.ok && big.ok && small.png !== big.png, "a bigger size draws bigger letters", [small.note, big.note]);
  ok(/font-size="36"/.test(big.svg) && /font-size="8"/.test(small.svg), "the SVG keeps the size (8 when not given, as before)");
  const huge = R.render({ w: 40, h: 40, bg: [0, 0, 0], ops: [{ op: "text", x: 0, y: 0, text: "A", fill: [255, 255, 255], size: 999 }] });
  ok(huge.ok && /font-size="160"/.test(huge.svg), "the size stops at 160");
}

/* the bytes: a flat picture is small, whole when read by zlib, and read back by the painter's own check; a noisy photograph is exact too */
{
  const flat = R.render({ w: 1024, h: 1024, bg: [10, 20, 30], ops: [{ op: "disc", x: 500, y: 500, r: 300, fill: [220, 40, 40] }, { op: "rect", x: 3, y: 5, w: 40, h: 999, fill: [200, 144, 7] }] }), q = pixels(flat.png);
  ok(flat.png.length < 200000 && q.at(500, 500).join() === "220,40,40" && q.at(1023, 1023).join() === "10,20,30" && q.at(3, 5).join() === "200,144,7", "a flat 1024 x 1024 picture is under 200 KB (its raw bytes are 4 MB)", String(flat.png.length));
  ok(R.checkAgainst("a red circle", { ops: [{ op: "disc", x: 500, y: 500, r: 300, fill: [220, 40, 40] }], w: 1024, h: 1024 }, { png: flat.png }).checked.join() === "colour red,1 round", "the check reads those bytes and says what it looked at");
  const n = 64 * 48 * 4, raw = Buffer.alloc(n); for (let i = 0; i < n; i++) raw[i] = i % 4 === 3 ? 255 : (Math.imul(i + 1, 2654435761) >>> 9) & 255;
  const noise = pixels(R.render({ w: 64, h: 48, photo: { w: 64, h: 48, rgba: raw.toString("base64") }, ops: [] }).png);
  let bad = 0; for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) { const o = (y * 64 + x) * 4, c = noise.at(x, y); if (c[0] !== raw[o] || c[1] !== raw[o + 1] || c[2] !== raw[o + 2]) bad++; }
  ok(bad === 0, "every pixel of a noisy photograph comes back", String(bad));
}
/* the picture checked against the task's own words, no model (484e76d7) */
const scene = { w: 96, h: 96, ops: [{ op: "disc", x: 48, y: 48, r: 20, fill: [220, 60, 50] }] };
const good = R.checkAgainst("a red circle", scene, { hz: 0, frames: ["x"] });
ok(good.ok, "red circle matches");

const badColour = R.checkAgainst("a green circle", scene, { hz: 0, frames: ["x"] });
ok(!badColour.ok && /green/.test(badColour.why), "green is named but not present");

const badCount = R.checkAgainst("circle and circle", { ops: [{ op: "disc" }] }, { frames: ["x"] });
ok(!badCount.ok && /shapes/.test(badCount.why), "two shapes named, one painted");

const badHz = R.checkAgainst("a 440 Hz tone", { ops: [] }, { hz: 220, frames: ["x"] });
ok(!badHz.ok && /Hz/.test(badHz.why), "tone frequency differs");


/* PUBLIC-READY finding 9: checkAgainst inspects painted pixels, Croatian colour/shape words, and counts */
{
  const redDiscScene = { w: 96, h: 96, bg: [12, 12, 14], ops: [{ op: "disc", x: 48, y: 48, r: 20, fill: [220, 60, 50] }] };
  const redDiscPic = R.render(redDiscScene);
  const hrMismatch = R.checkAgainst("nacrtaj zeleni krug", redDiscScene, redDiscPic);
  ok(!hrMismatch.ok && /green/.test(hrMismatch.why), "Croatian green circle fails on red disc", hrMismatch.why);

  const greenDiscScene = { w: 96, h: 96, bg: [12, 12, 14], ops: [{ op: "disc", x: 48, y: 48, r: 20, fill: [60, 180, 80] }] };
  const greenDiscPic = R.render(greenDiscScene);
  const hrMatch = R.checkAgainst("nacrtaj zeleni krug", greenDiscScene, greenDiscPic);
  ok(hrMatch.ok, "Croatian green circle passes on visible green disc", hrMatch.why);

  const hrInflected = R.checkAgainst("nacrtaj žutu zvijezdu i plavi kvadrat", {
    w: 96, h: 96, bg: [12, 12, 14],
    ops: [
      { op: "poly", pts: [[20, 10], [26, 28], [10, 18], [30, 18], [14, 28]], fill: [240, 220, 40] },
      { op: "rect", x: 52, y: 52, w: 28, h: 28, fill: [50, 100, 220] }
    ]
  }, null);
  ok(hrInflected.ok, "Croatian inflected colours and shapes pass when painted", hrInflected.why);

  const hrInflectedFail = R.checkAgainst("nacrtaj ljubičasti trokut", greenDiscScene, greenDiscPic);
  ok(!hrInflectedFail.ok && /purple/.test(hrInflectedFail.why), "Croatian purple triangle fails on green disc", hrInflectedFail.why);

  const offCanvasScene = { w: 96, h: 96, bg: [12, 12, 14], ops: [{ op: "disc", x: 500, y: 48, r: 20, fill: [60, 180, 80] }] };
  const offCanvasPic = R.render(offCanvasScene);
  const offCanvasChk = R.checkAgainst("a green circle", offCanvasScene, offCanvasPic);
  ok(!offCanvasChk.ok, "off-canvas green disc fails pixel check", offCanvasChk.why);

  const coveredScene = {
    w: 96, h: 96, bg: [12, 12, 14],
    ops: [
      { op: "disc", x: 48, y: 48, r: 20, fill: [60, 180, 80] },
      { op: "rect", x: 0, y: 0, w: 96, h: 96, fill: [220, 60, 50] }
    ]
  };
  const coveredPic = R.render(coveredScene);
  const coveredChk = R.checkAgainst("a green circle", coveredScene, coveredPic);
  ok(!coveredChk.ok && /green/.test(coveredChk.why), "green disc painted over by red rect fails pixel check", coveredChk.why);

  const mixedThree = {
    w: 96, h: 96, bg: [12, 12, 14],
    ops: [
      { op: "disc", x: 24, y: 48, r: 10, fill: [220, 60, 50] },
      { op: "rect", x: 40, y: 38, w: 20, h: 20, fill: [60, 180, 80] },
      { op: "poly", pts: [[70, 38], [88, 38], [79, 58]], fill: [50, 100, 220] }
    ]
  };
  const mixedThreePic = R.render(mixedThree);
  const threeBallsFail = R.checkAgainst("three balls", mixedThree, mixedThreePic);
  ok(!threeBallsFail.ok && /3/.test(threeBallsFail.why), "three balls fails when scene has 1 disc, 1 rect, 1 poly", threeBallsFail.why);

  const threeDiscsScene = {
    w: 96, h: 96, bg: [12, 12, 14],
    ops: [
      { op: "disc", x: 20, y: 48, r: 10, fill: [220, 60, 50] },
      { op: "disc", x: 48, y: 48, r: 10, fill: [60, 180, 80] },
      { op: "disc", x: 76, y: 48, r: 10, fill: [50, 100, 220] }
    ]
  };
  const threeDiscsPic = R.render(threeDiscsScene);
  const threeBallsPass = R.checkAgainst("three balls", threeDiscsScene, threeDiscsPic);
  ok(threeBallsPass.ok, "three balls passes with 3 on-canvas discs", threeBallsPass.why);

  const hrCountPass = R.checkAgainst("nacrtaj tri kugle", threeDiscsScene, threeDiscsPic);
  ok(hrCountPass.ok, "Croatian tri kugle passes with 3 on-canvas discs", hrCountPass.why);

  const hrCountFail = R.checkAgainst("nacrtaj cetiri kruga", threeDiscsScene, threeDiscsPic);
  ok(!hrCountFail.ok && /4/.test(hrCountFail.why), "Croatian cetiri kruga fails with only 3 discs", hrCountFail.why);
  /* A golden-yellow sun [250, 200, 40] has hue 45.7 degrees: it is yellow, not orange (agent/coder familytest paints it). */
  const goldScene = { w: 32, h: 32, bg: [12, 12, 14], ops: [{ op: "disc", x: 16, y: 16, r: 10, fill: [250, 200, 40] }] };
  const goldPic = R.render(goldScene);
  const goldYellow = R.checkAgainst("a yellow sun", goldScene, goldPic);
  ok(goldYellow.ok, "golden-yellow [250, 200, 40] passes as yellow", goldYellow.why);
  const goldOrange = R.checkAgainst("an orange disc", goldScene, goldPic);
  ok(!goldOrange.ok && /orange/.test(goldOrange.why), "golden-yellow [250, 200, 40] is not orange", goldOrange.why);
  const realOrange = { w: 32, h: 32, bg: [12, 12, 14], ops: [{ op: "disc", x: 16, y: 16, r: 10, fill: [240, 140, 30] }] };
  const realOrangeYellow = R.checkAgainst("a yellow disc", realOrange, R.render(realOrange));
  ok(!realOrangeYellow.ok, "orange [240, 140, 30] is not yellow", realOrangeYellow.why);
}

if (fails) process.exit(1);
console.log("all passed");
