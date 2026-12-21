/* NullCloud security guards: GAP-5 (NullShell.pause clears NativeConfirm) and GAP-7 (ncShared fills/selects action, never auto-runs).
   node tools/check/test_stations.js front/nullcloud */
"use strict";
const fs = require("fs"), path = require("path");
const K = require("../../../tools/check/testkit.js");
const root = path.join(__dirname, "..", "..", "..");

let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

(async function () {
  /* GAP-5: NullShell.pause() clears NativeConfirm on backgrounding */
  const shellSrc = fs.readFileSync(path.join(root, "front/nullcloud/src/android/java/meridian/front/nullcloud/NullShell.java"), "utf8");
  const bridgeSrc = fs.readFileSync(path.join(root, "front/nullcloud/src/android/java/com/meridian/nullcloud/NcBridge.java"), "utf8");
  ok(/public\s+NativeConfirm\s+confirm\(\)\s*\{\s*return\s+confirm;\s*\}/.test(bridgeSrc),
    "GAP-5: NcBridge exposes confirm() getter");
  const pauseMatch = shellSrc.match(/public\s+void\s+pause\s*\([^)]*\)\s*\{([^}]*)\}/);
  const pauseBody = pauseMatch ? pauseMatch[1] : "";
  ok(pauseBody.includes("confirm().clear()") || (pauseBody.includes("confirm()") && pauseBody.includes(".clear()")),
    "GAP-5: NullShell.pause() clears NativeConfirm", pauseBody.trim());

  /* GAP-7: ncShared with nullcloud:action=<id> prefills & selects action without auto-running runAction */
  const a = K.app("nullcloud");
  a.run('window.__ran = 0; runAction = function (act) { window.__ran++; window.__ranAct = act; };');
  a.run('window.ncShared("https://example.com/article", "nullcloud:action=summary");');
  const res = JSON.parse(a.run('JSON.stringify({ ran: window.__ran, action: state.action, src: state.src, view: state.view })'));
  ok(res.ran === 0, "GAP-7: ncShared with nullcloud:action=summary does not auto-run runAction", JSON.stringify(res));
  ok(res.action === "summary" && res.src === "https://example.com/article" && res.view === "read",
    "GAP-7: ncShared prefills source, selects action, and opens read view", JSON.stringify(res));

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})();
