/* Per-port driver changes: script safety, upgrade behavior and shell exit-code handling. */
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, n, detail) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && detail ? " | " + detail : "")); if (!c) fails++; };
const src = fs.readFileSync(path.join(__dirname, "..", "..", "..", "front", "chat-kit", "web", "ports-page.js"), "utf8");
const useStart = src.indexOf("  function useDriver(port, drv) {");
const useEnd = src.indexOf("\n\n  function mb(kb)", useStart);
const use = src.slice(useStart, useEnd);
const actStart = src.indexOf("  function act(port, a) {");
const actEnd = src.indexOf("\n  function ", actStart + 10);
const act = src.slice(actStart, actEnd);
ok(/if \(drv === "system"\)/.test(use) && /if \(drv !== "radv"\)/.test(use), "only system and RADV are accepted as per-port drivers");
ok(/"\$Z" -nt/.test(use), "a newer downloaded RADV archive triggers an update");
ok(/mktemp -d/.test(use) && /vulkan\.radeon\.so\.new/.test(use) && /mv -f/.test(use), "RADV is extracted to a temporary directory and atomically replaces the old working library");
ok(/function exitCode\(r\)/.test(src) && /if \(code !== 0\)/.test(act), "a completed Termux job is not reported as success unless its shell exit code is zero");
ok(/r && r\.out/.test(act) && /function \(err\)/.test(act), "missing output and rejected Termux calls produce an explicit failure");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
