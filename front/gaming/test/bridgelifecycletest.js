/* Gaming bridge lifecycle: source-level regressions for device work that outlives the WebView. */
"use strict";
const fs = require("fs"), path = require("path");
const { body } = require("../../../tools/check/testkit.js");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", "..", "..", f), "utf8");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const phone = R("front/gaming/src/android/java/com/meridian/shell/GamingPhone.java");
const shell = R("front/gaming/src/android/java/meridian/front/gaming/GamingShell.java");
ok(/AtomicBoolean benchBusy/.test(phone) && /benchBusy\.compareAndSet\(false, true\)/.test(phone),
  "native benchmark bridge admits only one concurrent run");
ok(/AtomicBoolean benchCancelRequested/.test(phone) && /while \(!finished\.get\(\)\)[\s\S]*?if \(benchCancelRequested\.get\(\)\) bench\.abort\.set\(true\)/.test(phone),
  "cancellation remains asserted across GamingBench.run() abort-flag resets");
ok(/public void benchNativeAbort\(\)\s*\{\s*benchCancelRequested\.set\(true\);\s*bench\.abort\.set\(true\);/.test(phone),
  "the Android Abort bridge cancels the native worker and its startup watchdog");
ok(/bench\.result = null;\s*bench\.status = "starting:" \+ k;[\s\S]*?new Thread\(\(\) ->/.test(phone),
  "a new native run clears the previous result and publishes a starting state before JavaScript can poll it");
ok(/public void pause\(\) \{[\s\S]*?stopSpeed\(\);[\s\S]*?stopBench\(\);[\s\S]*?evaluateJavascript\("window\.__gamingPause/.test(phone) &&
   /window\.__gamingPause&&window\.__gamingPause\(\)/.test(phone),
  "Activity pause cancels both native work and the WebView's active Run All sequence");
ok(/public void stop\(\)\s*\{\s*if \(!stopped\.compareAndSet\(false, true\)\) return;\s*pause\(\);/.test(phone) &&
   /Thread sw = saveWorker;[\s\S]*?if \(out != null\) try \{ out\.close\(\);/.test(phone) &&
   /HttpURLConnection connection = downloadsConnection\.getAndSet\(null\);[\s\S]*?connection\.disconnect\(\)/.test(phone),
  "Activity destroy is idempotent and tears down its worker, stream and download resources");
const pauseBody = body(shell, "public void pause(Activity act, WebView web)"), destroyBody = body(shell, "public void destroy(Activity act, WebView web)");
ok(/session\(act\)/.test(pauseBody) && /s\.phone\.pause\(\)/.test(pauseBody) &&
   /__gamingResume/.test(body(shell, "public void resume(Activity act, WebView web)")) &&
   /sessions\.remove\(act\)/.test(destroyBody) && /s\.phone\.stop\(\)/.test(destroyBody),
  "the Android shell forwards pause, resume and destroy to Gaming's lifecycle hooks");

const page = R("front/gaming/web/index.html"), helper = R("front/gaming/web/gaming-helper.js");
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const ui = stripComments(page + "\n" + helper);
const phoneExports = new Set([...phone.matchAll(/@JavascriptInterface\s+public\s+[\w<>?, \[\].]+\s+(\w+)\s*\(/g)].map(m => m[1]));
const phoneCalls = [...new Set([...ui.matchAll(/MeridianPhone\.([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]))];
ok(phoneCalls.every(n => phoneExports.has(n)),
  "every actual MeridianPhone call in Gaming has a matching @JavascriptInterface export",
  phoneCalls.filter(n => !phoneExports.has(n)).join(", "));
const gameScan = R("front/gaming/src/android/java/com/meridian/shell/GameScan.java");
const gameExports = new Set([...gameScan.matchAll(/@JavascriptInterface\s+public\s+[\w<>?, \[\].]+\s+(\w+)\s*\(/g)].map(m => m[1]));
const gameCalls = [...new Set([...ui.matchAll(/MeridianGames\.([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]))];
ok(gameCalls.every(n => gameExports.has(n)),
  "every actual MeridianGames call in Gaming has a matching GameScan bridge export",
  gameCalls.filter(n => !gameExports.has(n)).join(", "));
const scriptCatalog = R("phone/elevation/src/main/java/meridian/phone/elevation/Scripts.java");
const opRegistry = R("phone/elevation/src/main/java/meridian/phone/elevation/Ops.java");
const availableOps = new Set([
  ...[...scriptCatalog.matchAll(/add\(["']([a-z][a-z0-9._-]+)["']/g)].map(m => m[1]),
  ...[...opRegistry.matchAll(/case\s+["']([a-z][a-z0-9._-]+)["']/g)].map(m => m[1])
]);
const requestedOps = [...new Set([...ui.matchAll(/(?:op|gameOp|opP)\(\s*["']([a-z][a-z0-9._-]+)["']/g)].map(m => m[1]))];
ok(requestedOps.every(n => availableOps.has(n)),
  "literal privileged operation names used by Gaming exist in the Core Scripts/Ops catalog",
  requestedOps.filter(n => !availableOps.has(n)).join(", "));
ok(/function askOp\([\s\S]*?getElementById\("askrun"\)[\s\S]*?runner\(\)/.test(page) &&
   /function tuneApply\([\s\S]*?askOp\(/.test(page) &&
   /function tuneResetAll\([\s\S]*?askOp\(/.test(page),
  "tuning writes and resets require an explicit Gaming confirmation sheet before Core operations execute");

const appsBridge = R("phone/apps/src/android/java/meridian/phone/apps/AppsBridge.java");
ok(/interface AppLaunchCallback/.test(appsBridge) && /callback\.complete\(false/.test(appsBridge) && /callback\.complete\(true/.test(appsBridge),
  "shared app launcher exposes actual startActivity success or failure to callers");
ok(/@JavascriptInterface public boolean openApp\(String pkg\)/.test(phone) &&
   /apps\.openApp\(pkg, \(launched, reason\)/.test(phone) &&
   /__gamingAppLaunchResult/.test(phone) && /W\.__gamingAppLaunchResult/.test(helper),
  "Gaming waits for the real Android launch result and reports a failed launch to its UI");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
