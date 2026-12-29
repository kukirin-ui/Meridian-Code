/* NullCloud Android bridge lifecycle/share/contract regression. Run with:
   node tools/check/test_stations.js front/nullcloud
*/
"use strict";
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (v, name, detail) => {
  console.log((v ? "ok   " : "FAIL ") + name + (!v && detail ? " | " + detail : ""));
  if (!v) fails++;
};
const read = p => fs.readFileSync(path.resolve(__dirname, p), "utf8");
const bridge = read("../src/android/java/com/meridian/nullcloud/NcBridge.java");
const pdf = read("../../../fetch/pdf/src/android/java/com/meridian/nullcloud/NcPdf.java") + read("../../../fetch/pdf/src/main/java/meridian/fetch/pdf/Pages.java");   /* the limits are in plain Java */
const net = read("../../../fetch/download/src/android/java/com/meridian/nullcloud/NcNet.java");
const phone = read("../src/android/java/com/meridian/nullcloud/NullPhone.java");
const shell = read("../src/android/java/meridian/front/nullcloud/NullShell.java");
const manifest = read("../src/android/AndroidManifest.xml");
const activity = read("../../shell/src/android/java/com/meridian/shell/MainActivity.java");
const page = read("../web/index.html");

const called = new Set([...page.matchAll(/\bNC\.([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
const exposed = new Set([...bridge.matchAll(/@JavascriptInterface\s+public\s+(?:[\w<>.?]+\s+)+([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
const phoneCalled = new Set([...page.matchAll(/\bPhone\.([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
const phoneExposed = new Set([...phone.matchAll(/@JavascriptInterface\s+public\s+(?:[\w<>.?]+\s+)+([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
for (const name of called) ok(exposed.has(name), "frontend NC." + name + " is exposed by NcBridge");
for (const name of phoneCalled) ok(phoneExposed.has(name), "frontend Phone." + name + " is exposed by NullPhone");
ok(!/^\s*public\s+(?:[\w<>.?]+\s+)+(?:hasToken|setToken|server|setServer|request|termuxSettings|sysRead|batteryTemp)\s*\(/m.test(bridge),
  "removed token/server-era bridge methods stay absent");
ok(/pool\.run\(job\)/.test(bridge), "background bridge work uses the shared bounded Tasks pool");
ok(/live\.put\(id, c\)/.test(bridge) && /live\.remove\(id\)/.test(bridge) &&
   /cancelled\.add\(id\)/.test(bridge) && /c\.disconnect\(\)/.test(bridge),
  "model and page HTTP requests can be cancelled by id");
ok(/sessionId = UUID\.randomUUID\(\)/.test(bridge) &&
   /ncSession/.test(bridge), "a recreated Activity ignores late Termux results from its previous bridge");
ok(/BroadcastReceiver jobReceiver/.test(bridge) &&
   /registerReceiver\(jobReceiver, f, "com\.meridian\.permission\.FAMILY_RUN", null, 4\)/.test(bridge) &&
   /unregisterReceiver\(jobReceiver\)/.test(bridge), "dynamic Termux result receiver is owned and unregistered");
ok(/volatile boolean closed/.test(bridge) &&
   /if \(closed\) return;/.test(bridge) &&
   !/static NcBridge inst/.test(bridge), "closed bridge drops callbacks without a process-wide Activity singleton");
ok(/Map<Activity, Session>/.test(shell) && /sessions\.remove\(act\)/.test(shell) &&
   /s\.bridge\.close\(\)/.test(shell) && /s\.pool\.release\(\)/.test(shell),
  "NullShell releases the matching Activity session and its pool hold");
ok(/Intent\.ACTION_SEND/.test(phone) &&
   /Intent\.EXTRA_TEXT/.test(phone) &&
   /window\.ncShared/.test(phone), "text share is delivered to the page");
ok(/application\/pdf/.test(phone) &&
   /bridge\.pdfFromUri\(act, u\)/.test(phone), "shared PDF is routed through the existing PDF extractor");
ok(/getParcelableExtra\(Intent\.EXTRA_STREAM, Uri\.class\)/.test(phone) &&
   /getClipData\(\)/.test(phone), "shared PDF supports typed Android 13+ extras and ClipData fallback");
ok(/in\.setAction\(Intent\.ACTION_MAIN\)/.test(phone), "a handled share is consumed once");
ok(/pageReady/.test(phone) && /if \(!pageReady\) return/.test(phone), "share delivery waits until the page has installed its receive handler");
ok(/app\.newIntent\(this, i\)/.test(activity) &&
   /linkedFrom\(getIntent\(\)\)/.test(activity), "cold-start and already-open share intents reach ShellApp");
ok(/s\.bridge\.onResult\(act, request, result, data\)/.test(shell), "picker results route through the shell activity result");
ok(/android:mimeType="text\/plain"/.test(manifest) &&
   /android:mimeType="application\/pdf"/.test(manifest), "manifest advertises text and PDF shares");
const termuxReceiver = manifest.match(/<receiver\b[^>]*android:name="com\.meridian\.shell\.TermuxResult"[^>]*>/);
ok(!!termuxReceiver && /android:exported="false"/.test(termuxReceiver[0]),
  "manifest Termux receiver is not exported");

ok(/ConnectionObserver/.test(net) && /observer\.cancelled\(\)/.test(net) &&
   /observer\.closed\(c\)/.test(net), "public fetches observe cancellation and release each HTTP connection");
ok(/MAX_BYTES = 100L \* 1024 \* 1024/.test(pdf) && /fd\.getStatSize\(\)/.test(pdf),
  "PDF import rejects documents larger than the bounded input size");
ok(/MAX_PDF_BYTES = 100L \* 1024 \* 1024/.test(net) && /long room = MAX_PDF_BYTES - got/.test(net),
  "fetched PDF cache writes stop at the same bounded input size");
ok(/getCharSequenceExtra\(Intent\.EXTRA_TEXT\)/.test(phone), "text share accepts CharSequence payloads");
ok(/a\.runOnUiThread\(\(\) -> \{[\s\S]*a\.requestPermissions/.test(bridge) &&
   /permissionPending/.test(bridge), "Termux permission prompts are serialized and dispatched on the UI thread");
ok(bridge.includes("Net.check(a, url)"),
  "DownloadManager model downloads obey the shared app, family and hard-offline network gate");
ok(/source\.getScheme\(\)/.test(bridge) && /source\.getUserInfo\(\)/.test(bridge) &&
   /huggingface\.co/.test(bridge), "model downloads are HTTPS-only and restricted to the catalog host");
ok(/s\.bridge\.onPerm\(act, request, grants\)/.test(shell),
  "permission results are delivered to the matching Activity bridge");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
