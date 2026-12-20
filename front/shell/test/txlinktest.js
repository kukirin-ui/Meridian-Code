/* Connect Termux in the apps (mshell.js txConnect / txHandOff, inside each app's whole page): the line comes from the
   app's own bridge (phone/termux-jobs PageJob.linkLine), never from a copy in the page; with Meridian Core on the phone,
   an app does not hand its own line to Termux but opens Core, which links Termux for the whole family; without Core the
   app copies its line and opens Termux by itself (standalone).   node tools/check/test_stations.js front/shell */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const K = require(path.join(root, "tools/check/testkit.js"));
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };

const src = fs.readFileSync(path.join(root, "front/shell/web/mshell.js"), "utf8") + fs.readFileSync(path.join(root, "bus/link/web/chat-bus-link.js"), "utf8")
  + fs.readFileSync(path.join(root, "front/chat/web/chat-front-chat.js"), "utf8");
ok(!/allow-external-apps=true/.test(src), "no page keeps its own copy of the Termux line");

/* a stand-in phone: Termux refuses (the quick job is not "ok"), so Connect must hand off */
const phone = (coreInstalled) => "window.__seen = []; var P = window.MeridianPhone || (window.MeridianPhone = {});"
  + "P.linkLine = function () { return 'LINE-FROM-JAVA'; };"
  + "P.clip = function (t) { __seen.push('clip:' + t); }; P.copy = P.clip; P.openTermux = function () { __seen.push('termux'); };"
  + "P.openApp = function (p) { __seen.push('open:' + p); }; P.firstConnect = undefined;"
  + "P.appInstalled = function (p) { return " + (coreInstalled ? "p === 'com.meridian.core'" : "false") + "; };"
  + "window.MeridianData = { available: function () { return " + (coreInstalled ? "'1'" : "'0'") + "; } };";

for (const app of ["chat", "nullcloud"]) {
  const a = K.app(app);
  ok(a.run(phone(false) + "MeridianFamilyUi.termuxLine()") === "LINE-FROM-JAVA", app + ": the line is the bridge's (Java's one line)");
  const alone = a.run(phone(false) + "window.NC = undefined; JSON.stringify([String(MeridianFamilyUi.coreLinksTermux()), __seen])");
  ok(JSON.parse(alone)[0] === "false", app + ": without Core the app links Termux itself", alone);
}
const c = K.app("chat");
const withCore = JSON.parse(c.run(phone(true) + "var r = MeridianFamilyUi.coreLinksTermux(); JSON.stringify([r])"));
ok(withCore[0] === true, "chat: with Core on the phone, Core links Termux", withCore);
/* the hand-off itself, as the header's Connect reaches it after Termux refused */
const handCore = JSON.parse(c.run(phone(true) + "MeridianPhone.startJob = function () { return 'refused'; }; MeridianPhone.jobStatus = function () { return '{\"done\":true,\"out\":\"allow-external-apps\"}'; };"
  + "window.__mshellPhoneArmed = null; var r = String(MeridianFamilyUi.connectTermux()); JSON.stringify([r, __seen])"));
ok(handCore[0] === "core" && handCore[1].indexOf("open:com.meridian.core") >= 0 && !handCore[1].some((x) => /^clip:/.test(x)), "chat with Core: Connect opens Core and copies nothing of its own", handCore);
const handAlone = JSON.parse(c.run(phone(false) + "MeridianPhone.startJob = function () { return 'refused'; }; window.__mshellPhoneArmed = null; var r = String(MeridianFamilyUi.connectTermux()); JSON.stringify([r, __seen])"));
ok(handAlone[1].indexOf("clip:LINE-FROM-JAVA") >= 0 && handAlone[1].indexOf("termux") >= 0, "chat alone: Connect copies Java's line and opens Termux", handAlone);
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
