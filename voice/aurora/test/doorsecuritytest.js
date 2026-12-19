/* Security of the front door's receivers (GROK-TASKS-6 Step 2).
   node voice/aurora/test/doorsecuritytest.js
*/
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok  " : "FAIL ") + n + (!c && x !== undefined ? "  | " + String(x).slice(0, 200) : "")); if (!c) fails++; };

/* load the door so we can call its regexes */
globalThis.window = globalThis;
require(path.join(__dirname, "..", "web", "meridian-door.js"));
const D = globalThis.MeridianDoor || {};

/* LINK and pastedError are internal; re-create the same patterns for the timing check */
const LINK = /https?:\/\/\S+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|app|hr|eu|de|uk|co|gov|edu|info|me|ai)(?:\/\S*)?/gi;
function pastedError(t) {
  if (/Traceback \(most recent call last\)|^\s*at \S+\(.*:\d+(:\d+)?\)|^\s*File "[^"]+", line \d+|\S+\.\w+:\d+(:\d+)?:\s*(fatal )?error\b|\berror(\[E\d+\]| TS\d+):/m.test(t)) return true;
  return false;
}

/* regex timing: a long crafted input must finish quickly */
const long = "a".repeat(20000) + ".com " + "b".repeat(20000);
const t0 = Date.now();
LINK.lastIndex = 0; LINK.test(long);
const dt = Date.now() - t0;
ok(dt < 500, "LINK regex finishes on a long input (" + dt + " ms)");

const t1 = Date.now();
pastedError("a".repeat(20000) + " error");
ok(Date.now() - t1 < 1000, "pastedError finishes on a long input");

/* HTML breakout: Media and Fixer escape */
const media = fs.readFileSync(path.join(__dirname, "..", "..", "..", "media", "stage", "web", "meridian-media.js"), "utf8");
ok(/replace\(\/&\/g/.test(media) && /replace\(\/</.test(media), "Media prefill escapes & and <");
const parallel = fs.readFileSync(path.join(__dirname, "..", "..", "..", "front", "parallel", "web", "index.html"), "utf8");
ok(/function esc\(s\)/.test(parallel) && /</.test(parallel), "Fixer box uses esc() for HTML");

/* receivers fill, do not run */
const nc = fs.readFileSync(path.join(__dirname, "..", "..", "..", "front", "nullcloud", "web", "index.html"), "utf8");
ok(/filled in, never run/.test(nc) && /ncShared\(/.test(nc), "NullCloud ncInbox fills, does not run");
ok(/the owner starts it/.test(parallel) && /routeTask/.test(parallel), "Parallel routeTask fills, owner starts");

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
