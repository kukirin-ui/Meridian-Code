/* J7 haptics: a tap on the steps pill, a confirm when a run ends well, a reject when it fails (meridian-steps.js feel,
   the apps' phone bridge hapticKind), and a tap on Chat's Send. node tools/check/test_stations.js front/steps */
"use strict";
const path = require("path"), fs = require("fs");
globalThis.window = globalThis;
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x) : "")); if (!c) fails++; };
const felt = [];
globalThis.MeridianPhone = { haptic: () => felt.push("tap"), hapticKind: (k) => felt.push(k) };
require(path.join(__dirname, "..", "..", "..", "kernel", "page", "web", "meridian-page.js"));
require(path.join(__dirname, "..", "web", "meridian-steps.js"));
const S = globalThis.MeridianSteps;
S.begin("Fixer", "a").end(true, "");
S.begin("Coder", "b").end(false, "");
ok(felt.join() === "done,failed", "a run that ends well feels like a confirm, one that fails like a reject", felt);
const root = path.join(__dirname, "..", "..", "..");
const src = fs.readFileSync(path.join(__dirname, "..", "web", "meridian-steps.js"), "utf8");
ok(/pillEl\.addEventListener\("click", function \(\) \{ feel\(""\);/.test(src), "a tap on the pill feels like a tap");
ok(/send\.onclick=\(\)=>\{ haptic\(\); doSend\(\); \}/.test(fs.readFileSync(path.join(root, "front/chat/web/chat-front-chat.js"), "utf8")), "Send feels like a tap (Chat's own haptics setting too)");
const db = fs.readFileSync(path.join(root, "phone/device-actions/src/android/java/meridian/phone/deviceactions/DeviceBridge.java"), "utf8");
ok(/"done"\.equals\(kind\) \? 16 : [^;]*"failed"\.equals\(kind\) \? 17 : 3/.test(db) && !/FLAG_IGNORE_GLOBAL_SETTING/.test(db), "Android 11+: CONFIRM and REJECT, else the short tap; Android's own setting is never overridden");
for (const p of ["front/chat/src/android/java/com/meridian/shell/Deck.java", "front/gaming/src/android/java/com/meridian/shell/GamingPhone.java", "front/nullcloud/src/android/java/com/meridian/nullcloud/NullPhone.java", "front/parallel/src/android/java/com/meridian/shell/ParallelPhone.java"])
  ok(/public void hapticKind\(String kind\) \{ device\.haptic\(kind\); \}/.test(fs.readFileSync(path.join(root, p), "utf8")), p.split("/")[1] + "'s page can ask for it");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
