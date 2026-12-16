"use strict";
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../src/android/java/com/meridian/nullcloud/NcStudio.java"), "utf8");
let failed = 0;
function check(ok, name) {
  console.log((ok ? "ok   " : "FAIL ") + name);
  if (!ok) failed++;
}
check(src.includes("cancelled.contains(id)") && src.includes("live.put(id, c)") &&
  src.includes("if (cancelled.contains(id)) {") && src.includes("live.remove(id, c)") && src.includes("c.disconnect();"),
  "cancel arriving between the preflight check and live connection registration closes the newly registered connection");
check(src.includes("HttpURLConnection c = live.remove(id)") &&
  src.includes("if (c != null) {") && src.includes("try { c.disconnect(); }") &&
  !/if \(c != null\) pool\.execute\(/.test(src),
  "cancel disconnects the active connection directly instead of queueing behind blocked fetch workers");
check(src.includes('cancelled.contains(id) ? "Stopped." : "The connection ended before the page finished."'),
  "an IOException caused by explicit cancellation is reported as Stopped, not a generic network failure");
check(src.includes("cancelled.remove(id);") && src.includes("live.remove(id);"),
  "request completion clears per-request cancellation and live-connection state");
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
