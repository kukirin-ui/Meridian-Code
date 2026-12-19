/* A picture is checked against the task's words with no model (GROK-TASKS-7 Step 3).
   node media/render/test/rendertest.js
*/
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok  " : "FAIL ") + n); if (!c) fails++; };

globalThis.window = globalThis;
require(path.join(__dirname, "..", "web", "meridian-render.js"));
const R = globalThis.MeridianRender;

const scene = { w: 96, h: 96, ops: [{ op: "disc", x: 48, y: 48, r: 20, fill: [220, 60, 50] }] };
const good = R.checkAgainst("a red circle", scene, { hz: 0, frames: ["x"] });
ok(good.ok, "red circle matches");

const badColour = R.checkAgainst("a green circle", scene, { hz: 0, frames: ["x"] });
ok(!badColour.ok && /green/.test(badColour.why), "green is named but not present");

const badCount = R.checkAgainst("circle and circle", { ops: [{ op: "disc" }] }, { frames: ["x"] });
ok(!badCount.ok && /shapes/.test(badCount.why), "two shapes named, one painted");

const badHz = R.checkAgainst("a 440 Hz tone", { ops: [] }, { hz: 220, frames: ["x"] });
ok(!badHz.ok && /Hz/.test(badHz.why), "tone frequency differs");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
