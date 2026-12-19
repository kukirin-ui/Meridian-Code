/* MeridianExec.op (meridian-priv.js): a typed operation goes to MeridianAsync.op as its name and a JSON array of text,
   never as a command, and its answer comes back in run's shape. node tools/check/test_stations.js phone/elevation */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-priv.js"), "utf8");
function page(withOp) {
  const sent = [];
  /* the page parts meridian-priv.js touches outside MeridianExec (its capability badge) answer as an empty page */
  const any = new Proxy(function () { }, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : any), apply: () => any, set: () => true });
  const ctx = { setTimeout, clearTimeout, setInterval: () => 0, MeridianClock: { every: () => ({ stop() {} }) }, Promise, JSON, console, document: any, localStorage: any, navigator: any, location: any };
  ctx.window = ctx;
  ctx.MeridianAsync = { state: () => 1, run() { sent.push(["run"].concat([].slice.call(arguments))); }, live() { sent.push(["live"].concat([].slice.call(arguments))); } };
  if (withOp) ctx.MeridianAsync.op = function (id, op, args, live) { sent.push(["op", id, op, args, live]); setTimeout(() => ctx.__coreAsync(id, { ok: 1, exit: 0, code: 0, out: "NOW=1", err: "" }), 0); };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return { ctx, sent };
}
(async function () {
  const p = page(true);
  const r = await p.ctx.MeridianExec.opP("sysfs.write", ["root", "/sys/kernel/gpu/gpu_max_clock", 800000]);
  const s = p.sent[0];
  ok(s && s[0] === "op" && s[2] === "sysfs.write" && s[3] === '["root","/sys/kernel/gpu/gpu_max_clock","800000"]' && s[4] === false, "the name and a JSON array of text go to MeridianAsync.op", JSON.stringify(s));
  ok(p.sent.every((x) => x[0] === "op"), "nothing goes to run or live");
  ok(r.ok && r.code === 0 && r.out === "NOW=1" && r.via === "core", "the answer comes back in run's shape", JSON.stringify(r));
  await p.ctx.MeridianExec.opP("gpu.info", [], { live: true });
  ok(p.sent[1][4] === true, "a live reading asks for the live thread");
  const old = page(false);
  const n = await old.ctx.MeridianExec.opP("gpu.info", []);
  ok(n.via === "none" && old.sent.length === 0, "without MeridianAsync.op the page hears 'none' and nothing else is tried");
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
