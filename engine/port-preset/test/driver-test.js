/* Per-port driver changes: real MeridianPorts.useDriver, exitCode and act execution. */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + JSON.stringify(d) : "")); if (!c) fails++; };

(async () => {
  const a = K.app("chat");
  const P = a.run("MeridianPorts");
  ok(P && typeof P.useDriver === "function" && typeof P.exitCode === "function" && typeof P.act === "function",
    "MeridianPorts exposes useDriver, exitCode and act at runtime");

  const sys = P.useDriver(8080, "system");
  const radv = P.useDriver(8080, "radv");
  const bad = P.useDriver(8080, "bogus;rm -rf /");
  ok(/# driver system/.test(sys) && /echo DONE/.test(sys), "system driver script writes system env and prints DONE", sys);
  ok(/NODRIVER unknown driver/.test(bad) && /exit 3/.test(bad) && !/rm -rf/.test(bad),
    "only system and RADV are accepted; unknown driver names fail closed with exit 3", bad);
  ok(/"\$Z" -nt/.test(radv), "a newer downloaded RADV archive triggers an update");
  ok(/mktemp -d/.test(radv) && /vulkan\.radeon\.so\.new/.test(radv) && /mv -f/.test(radv),
    "RADV is extracted to a temporary directory and atomically replaces the old working library");

  /* Real exitCode() runtime checks */
  ok(P.exitCode({ ok: true, out: "DONE\nexit 0" }) === 0 && P.exitCode({ ok: true, out: "fail\nexit 3" }) === 3 && P.exitCode({ ok: true, out: "no exit line" }) === null && P.exitCode({ ok: false, out: "exit 0" }) === null,
    "exitCode() parses trailing exit status and rejects missing/failed envelopes");

  /* Real act() runtime checks with stubbed Termux runner via MeridianPage */
  const actRes = await a.run(
    "(async function () {" +
    "  var next = null;" +
    "  termuxRun = function () { return next(); };" +
    
    "  next = function () { return Promise.resolve({ ok: true, out: 'DONE\\nexit 0' }); };" +
    "  var rOk = await MeridianPorts.act(8080, 'system');" +
    "  next = function () { return Promise.resolve({ ok: true, out: 'boom\\nexit 2' }); };" +
    "  var rNonZero = await MeridianPorts.act(8080, 'system');" +
    "  next = function () { return Promise.resolve({ ok: true, out: '' }); };" +
    "  var rEmpty = await MeridianPorts.act(8080, 'system');" +
    "  next = function () { return Promise.reject('bridge offline'); };" +
    "  var rRej = await MeridianPorts.act(8080, 'system');" +
    "  return JSON.stringify({ rOk: rOk, rNonZero: rNonZero, rEmpty: rEmpty, rRej: rRej });" +
    "})()"
  );
  const ar = JSON.parse(actRes);
  ok(/takes effect at this port's next start/.test(ar.rOk) &&
     /did not complete successfully \(exit 2\)/.test(ar.rNonZero) &&
     /no exit status/.test(ar.rEmpty) &&
     /action failed: bridge offline/.test(ar.rRej),
    "act() succeeds only on exit 0 and reports explicit failures on non-zero exit, missing output, or rejected Termux call", ar);

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
