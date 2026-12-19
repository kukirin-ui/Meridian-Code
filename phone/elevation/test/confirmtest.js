/* MeridianExec.confirm (meridian-priv.js): a command the page cannot run by itself goes to the app's native dialog
   (MeridianAsync.confirmRun) with its title and exact text; nothing goes to run or live, Cancel comes back as declined and
   Run's answer in run's shape. node tools/check/test_stations.js phone/elevation */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-priv.js"), "utf8");
function page(answer, opts) {
  opts = opts || {};
  const sent = [];
  /* the page parts meridian-priv.js touches outside MeridianExec (its capability badge) answer as an empty page */
  const any = new Proxy(function () { }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : any), apply: () => any, set: () => true });
  const ctx = { setTimeout, clearTimeout, setInterval: () => 0, MeridianClock: { every: () => ({ stop() {} }) }, Promise, JSON, console, document: any, localStorage: any, navigator: any, location: any };
  ctx.window = ctx;
  ctx.MeridianAsync = { state: () => (opts.down ? -1 : 1), op() { sent.push(["op"]); } };
  if (!opts.noDialog) ctx.MeridianAsync.confirmRun = function (id, title, command) { sent.push(["confirmRun", id, title, command]); setTimeout(() => ctx.__coreAsync(id, answer), 0); };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return { ctx, sent };
}
(async function () {
  const p = page({ ok: 1, exit: 0, code: 0, out: "Enforcing\n", err: "" });
  const r = await p.ctx.MeridianExec.confirmP("Labs: run on this phone", "getenforce");
  const s = p.sent[0];
  ok(s && s[0] === "confirmRun" && /^mpriv/.test(s[1]) && s[2] === "Labs: run on this phone" && s[3] === "getenforce", "the title and the exact command go to the native dialog", JSON.stringify(s));
  ok(p.sent.length === 1, "nothing else is sent");
  ok(r.ok && r.code === 0 && r.out === "Enforcing\n" && r.via === "core", "Run's answer comes back in run's shape", JSON.stringify(r));
  const c = page({ ok: 0, declined: 1 });
  const n = await c.ctx.MeridianExec.confirmP("t", "dmesg");
  ok(!n.ok && n.declined === true && n.via === "none", "Cancel comes back as declined", JSON.stringify(n));
  const d = page({ ok: 1 }, { down: true });
  const m = await d.ctx.MeridianExec.confirmP("t", "dmesg");
  ok(m.via === "none" && d.sent.length === 0, "without Core's helper no dialog opens");
  const e = page({ ok: 1 }, { noDialog: true });
  const q = await e.ctx.MeridianExec.confirmP("t", "dmesg");
  ok(q.via === "none" && e.sent.length === 0, "an app without the dialog hears 'none' and nothing else is tried");
  let seen = null;
  const w = page({ ok: 1, exit: 0, code: 0, out: "", err: "" });
  const real = w.ctx.MeridianExec.confirm;
  w.ctx.MeridianExec.confirm = function (t, cmd, cb) { seen = cmd; return real(t, cmd, cb); };
  await w.ctx.MeridianExec.confirmP("t", "cat /proc/modules");
  ok(seen === "cat /proc/modules", "confirmP goes through MeridianExec.confirm, so a wrapper (meridian-watch.js) sees it");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
