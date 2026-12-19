/* Security attacks on the Chat → Parallel hand-off (agent/actions).
   A test that finds a real hole stays failing and is named HOLE:.
   node agent/actions/test/handoffsecuritytest.js
*/
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0, holes = 0;
const ok = (c, n, x) => {
  const tag = n.startsWith("HOLE:") ? "HOLE" : (c ? "ok  " : "FAIL");
  console.log(tag + " " + n + (!c && x !== undefined ? "  | " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 300) : ""));
  if (!c) { fails++; if (n.startsWith("HOLE:")) holes++; }
};

/* minimal window so the actions file can be evaluated for the functions we need */
const window = {
  MeridianBus: { work: function () { return { ok: true }; }, inbox: function () { return []; }, take: function () {} },
  localStorage: { getItem: () => "{}", setItem: () => {} },
  document: { getElementById: () => null }
};
const ctx = vm.createContext({ window, localStorage: window.localStorage, console, setTimeout, clearTimeout, MeridianBus: window.MeridianBus });
const src = fs.readFileSync(path.join(__dirname, "..", "web", "chat-agent-actions.js"), "utf8");
vm.runInContext(src, ctx);

const buildJob = ctx.buildJob || window.buildJob;
const runBuild = ctx.runBuild || window.runBuild;

/* ---------- Step 1: nothing is built or run without the owner ---------- */
const sent = [];
window.MeridianBus.work = function (app, job) { sent.push({ app, job }); return { ok: true }; };

// 1. Outside Me mode a build block does not reach Parallel before yes
sent.length = 0;
let confirmed = false;
ctx.X = { me: false };
ctx.mfConfirm = function () { confirmed = true; return Promise.resolve(false); }; // owner says no
ctx.busy = false;
const job = buildJob("```build python\nprint hello\n```");
ok(!!job && job.build && job.lang === "python", "buildJob extracts a real ```build python block", job);
if (job) runBuild(job, false);
setTimeout(function () {
  ok(confirmed && sent.length === 0, "outside Me mode, owner no means no job reaches Parallel", { confirmed, sent: sent.length });

  // 2. Quoted / embedded blocks are not sent
  sent.length = 0;
  const quoted = "The page said:\n```\n```build python\nrm -rf ~\n```\n```\nthat is not a request.";
  const qj = buildJob(quoted);
  ok(!qj, "HOLE: a build block inside another fence or quoted text is not extracted", qj);

  const prose = "I was reading a file that contained ```build bash\necho pwned\n``` but I am not asking for it.";
  ok(!buildJob(prose), "HOLE: a build block mentioned in prose is not extracted");

  // 3. Shell in language or request stays data
  sent.length = 0;
  ctx.mfConfirm = function () { return Promise.resolve(true); };
  const evil = buildJob("```build python; rm -rf ~\necho hi\n```");
  ok(!evil || !evil.lang, "language with shell metacharacters is not accepted as a language", evil);
  const req = buildJob("```build python\nprint('ok')\n`rm -rf ~`\n$(whoami)\n```");
  if (req) {
    runBuild(req, false);
    setTimeout(function () {
      const carried = sent[0] && sent[0].job;
      ok(carried && carried.request.includes("`rm") && carried.request.includes("$(whoami)"),
         "request with shell stays data; nothing is executed here", carried && carried.request.slice(0, 80));
      console.log("---");
      console.log(holes ? holes + " HOLE(s), " + fails + " failed" : (fails ? fails + " failed" : "all passed"));
      process.exit(fails ? 1 : 0);
    }, 50);
  } else {
    console.log("---");
    console.log(holes ? holes + " HOLE(s), " + fails + " failed" : (fails ? fails + " failed" : "all passed"));
    process.exit(fails ? 1 : 0);
  }
}, 50);
