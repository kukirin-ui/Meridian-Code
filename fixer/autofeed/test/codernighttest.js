/* The Coder as the overnight feed's last rung (start({ coder: true })): a generated case the ladder did not fix becomes a
   project folder in Termux, a Coder session (every change automatic, cards: false) works on it, and the Sandbox's own
   verify judges its fixed files. Here the Termux home is a temporary folder, the Coder is the real one with a scripted
   model, and the Sandbox is the local one (_localsandbox.js).   node tools/check/test_stations.js fixer/autofeed */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const __K = require(path.join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
let fails = 0;
const ok = (c, name, x) => { console.log((c ? "ok   " : "FAIL ") + name + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 700) : "")); if (!c) fails++; };
global.window = globalThis;
require(__K.web("meridian-clock.js"));
const TERMUX = "/data/data/com.termux/files/home", home = fs.mkdtempSync(path.join(os.tmpdir(), "night-"));
const sh = (cmd) => { try { return { out: cp.execSync(cmd, { shell: "/bin/sh", env: Object.assign({}, process.env, { HOME: home }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), code: 0 }; } catch (e) { return { out: String(e.stdout || "") + String(e.stderr || ""), code: e.status || 1 }; } };
const local = require("./_localsandbox.js");
const jobs = [];
globalThis.MeridianSandbox = Object.assign({}, local, { job: (cmd) => { jobs.push(cmd); return Promise.resolve(sh(cmd.split(TERMUX).join(home))); } });
require(path.join(__dirname, "..", "..", "..", "kernel", "model-tools", "web", "meridian-tools.js"));
require(path.join(__dirname, "..", "..", "..", "agent", "coder", "web", "meridian-coder.js"));
const RealCoder = globalThis.MeridianCoder;
const asked = [];
function env(replies) {
  return {
    job: (cmd) => Promise.resolve(sh(cmd)),
    ask: (job, body) => {
      const sys = body.messages[0].content; asked.push(job);
      if (job === "judge") return Promise.resolve({ ok: true, text: "OK" });
      if (/You write ONE small program that reproduces/.test(sys)) return Promise.resolve({ ok: true, text: "NONE: the check is the reproduction" });
      if (/^You fix code\. Reply with the change/.test(sys)) return Promise.resolve({ ok: true, text: "no patch" });
      if (/You plan coding work/.test(sys)) return Promise.resolve({ ok: true, text: "1. Read main.py\n2. Fix add" });
      const r = replies.shift(); return Promise.resolve({ ok: true, text: r === undefined ? "TOOL: finish\nSUMMARY: out of script" : r });
    },
    cards: () => Promise.resolve(""), ctx: () => 32768, answer: (n) => Math.min(n, 65536), rank: () => null, outcome: () => { },
    learn: () => { throw new Error("the feed keeps the card: the Coder must not save one"); }, fix: () => { throw new Error("the feed keeps the card"); }, change: () => null
  };
}
let replies = [];
/* the page's registry hands out W.MeridianCoder when asked for "coder": here a wrapper that gives each session the scripted model */
globalThis.MeridianCoder = { session: (o) => RealCoder.session(o, env(replies)) };
require(__K.web("meridian-struct.js")); const R0 = require(__K.web("meridian-repair.js")); globalThis.MeridianRepair = { check: R0.check };   /* no templates here: the case is the Coder's */
require(__K.web("meridian-autofeed.js"));
const AF = globalThis.MeridianAutoFeed;

(async () => {
  const c = { id: "g1", lang: "python", size: 5, files: [{ path: "main.py", broken: "def add(a, b):\n    return a - b\n\nprint(add(2, 3))\n" }], expect: "5\n",
    run: { build: "", cmd: "python3 main.py", timeoutS: 10 }, error: { text: "stdout differs: printed -1, expected 5" } };
  replies = ["TOOL: read\nPATH: main.py", "TOOL: edit\nPATH: main.py\n<<<<<<< SEARCH\n    return a - b\n=======\n    return a + b\n>>>>>>> REPLACE", "TOOL: check", "TOOL: finish\nSUMMARY: add adds"];
  const r = await AF._coderFix({ on: true }, 1, c);
  ok(r && r.v && r.v.pass === true && r.fix.by === "coder" && r.fix.model === "coder", "the Coder fixed the case, and the Sandbox's own verify passed it", r && r.v);
  ok(r && /return a \+ b/.test(r.fix.files[0].text) && r.fix.files.length === 1, "the fixed files are the case's own files, read back from the folder", r && r.fix.files);
  ok(jobs.some((j) => /Check: sh \.meridian-check\.sh/.test(Buffer.from((j.match(/printf %s '([A-Za-z0-9+/=]+)' \| base64 -d > "MERIDIAN.md"/) || [])[1] || "", "base64").toString())), "the project's check is its own script, comparing the output with .meridian-expected");
  ok(!fs.existsSync(path.join(home, "meridian-sandbox", "coder")) || fs.readdirSync(path.join(home, "meridian-sandbox", "coder")).length === 0, "the folder is removed when it ends");
  ok(asked.includes("judge") && asked.filter((j) => j === "agent").length >= 2, "the whole Coder ran: its own turns and its review");

  /* the Coder changes nothing: not fixed, and said */
  replies = ["TOOL: finish\nSUMMARY: nothing to do"];
  const r2 = await AF._coderFix({ on: true }, 2, c);
  ok(r2 && r2.v.pass === false && /changed nothing/.test(r2.v.diff), "a Coder run that changes nothing is not a fix", r2 && r2.v);


  /* finding 15: an edit to .meridian-expected never counts as a fix */
  replies = ["TOOL: edit\nPATH: .meridian-expected\n<<<<<<< SEARCH\n5\n=======\nhello\n>>>>>>> REPLACE", "TOOL: finish\nSUMMARY: changed expected"];
  const r15 = await AF._coderFix({ on: true }, 3, c);
  ok(r15 && (r15.v.pass === false || /nothing/.test(r15.v.diff || "")), "an edit to .meridian-expected is refused or not proven; the case is not fixed by it", r15 && r15.v);


  /* finding 18: an overnight case with an unsafe file path is refused as a whole (never silently drops the file) */
  const badCases = [
    { id: "bad-dotdot", lang: "python", size: 5, files: [{ path: "main.py", broken: "print(5)\n" }, { path: "../outside.txt", broken: "nope\n" }], expect: "5\n", run: { build: "", cmd: "python3 main.py", timeoutS: 10 }, error: { text: "bad" } },
    { id: "bad-abs", lang: "python", size: 5, files: [{ path: "main.py", broken: "print(5)\n" }, { path: "/etc/passwd", broken: "nope\n" }], expect: "5\n", run: { build: "", cmd: "python3 main.py", timeoutS: 10 }, error: { text: "bad" } },
    { id: "bad-shell", lang: "python", size: 5, files: [{ path: "main.py", broken: "print(5)\n" }, { path: "sub/$(id).py", broken: "nope\n" }], expect: "5\n", run: { build: "", cmd: "python3 main.py", timeoutS: 10 }, error: { text: "bad" } }
  ];
  for (const bc of badCases) {
    const jobsBefore = jobs.length;
    replies = ["TOOL: finish\nSUMMARY: should never run"];
    const rb = await AF._coderFix({ on: true }, 4, bc);
    ok(rb && rb.v && rb.v.pass === false && rb.v.refused === true && /unsafe/i.test(rb.v.diff || ""),
      "unsafe file path (" + bc.id + ") refuses the entire overnight case", rb);
    ok(jobs.length === jobsBefore,
      "unsafe file path (" + bc.id + ") runs zero sandbox shell jobs", jobs.length - jobsBefore);
  }

  fs.rmSync(home, { recursive: true, force: true });
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL threw " + (e && e.stack || e)); process.exit(1); });
