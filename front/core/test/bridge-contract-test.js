/* Core Android WebView bridge contract: bounds and origin/network hardening stay in place. */
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const source = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/CoreActivity.java"), "utf8");

function section(start, end) {
  const a = source.indexOf(start);
  assert(a >= 0, "missing source section: " + start);
  const b = source.indexOf(end, a + start.length);
  assert(b > a, "missing section terminator: " + end);
  return source.slice(a, b);
}

assert(source.includes("MAX_BRIDGE_METHOD_CHARS = 128"), "bridge method length must be bounded");
assert(source.includes("MAX_BRIDGE_ARGS_CHARS = 131_072"), "bridge argument length must be bounded");
assert(source.includes("MAX_BRIDGE_CALLBACK_CHARS = 64"), "bridge callback length must be bounded");
/* a method name is valid only as an exact entry of NativeConfirm's schema table (stricter than the old name grammar) */
assert(source.includes("NativeConfirm.coreBridge(method, argsJson)"), "method names must be checked against NativeConfirm's schema table");
assert(source.includes('cb.matches("[A-Za-z0-9_]+")'), "callback names must use the safe identifier grammar");

const answer = section("    String answer(String method, String argsJson)", "    static boolean isLong(String m)");
assert(answer.indexOf("bridgeVerdict(method, argsJson)") >= 0, "answer must take NativeConfirm's verdict (method and argument schema)");
assert(answer.indexOf("bridgeVerdict(method, argsJson)") < answer.indexOf("new JSONObject(argsJson)"), "the schema must be checked before answer() reads an argument");
assert(answer.indexOf("validBridgeArgs(argsJson)") < answer.indexOf("new JSONObject(argsJson)"), "argument bounds must be checked before JSON parsing");

const bridge = section("    private final class Bridge", "\n}");
assert(bridge.includes("if (!validBridgeCallback(cb)) return;"), "start must reject invalid callback identifiers");
assert(bridge.includes("deliver(cb, no(v.why))"), "start must return NativeConfirm's refusal through its callback");
const gate = section("        private String allowed(String method, String argsJson)", "\n        }\n");
assert(gate.includes("OnlineApi.asks(method, argsJson)") && gate.includes("return confirm.passCore(method, argsJson, what) ? method : null;"), "a CONFIRM verdict must go through the one native confirm's scoped Core action gate");
assert(gate.includes("if (confirm == null) return null;") && /switch \(confirm\.passCoreOnMobile\(method, argsJson, cost\)\)[\s\S]*default: return null;/.test(gate), "on mobile data the same native confirm asks, and anything but a yes or a wait is a no");
for (const [name, at] of [["call", "public String call("], ["start", "public void start("]]) {
  const body = bridge.slice(bridge.indexOf(at)), deny = body.indexOf("Decision.DENY"), ask = body.indexOf("go = allowed(method, argsJson)"), no = body.indexOf("go == null"), run = body.indexOf("answer(go, argsJson)");
  assert(deny > 0 && deny < ask && ask < no && no < run, name + ": refused calls end first, the owner is asked, and only his yes reaches answer()");
}
/* what a yes turns into is asked of the gate once more (answer()): "Use mobile data" became setup.mobile, which the gate did
   not know, so setup never ran on mobile data (S26, 4.2.0). Every method the page starts or a yes answers with is in its table */
const table = fs.readFileSync(path.resolve(__dirname, "../../shell/src/main/java/com/meridian/shell/NativeConfirm.java"), "utf8");
const page = fs.readFileSync(path.resolve(__dirname, "../web/core-page.js"), "utf8");
const known = (m) => table.includes('"' + m + '"');
const wanted = new Set([...gate.matchAll(/return "([a-z]+\.[A-Za-z]+)";/g), ...page.matchAll(/goBtn\("([a-z]+\.[A-Za-z]+)"/g), ...page.matchAll(/data-start="([a-z]+\.[A-Za-z]+)"/g), ...page.matchAll(/\bstart\("([a-z]+\.[A-Za-z]+)"/g)].map((x) => x[1]));
assert(wanted.has("setup.mobile") && wanted.size > 5, "the methods are read from the page and the gate");
for (const m of wanted) assert(known(m), "Core's gate does not know " + m + ", which its own page or a yes uses");
assert(source.includes("protected void onStop()") && source.includes("confirm.clear()"), "Core must clear NativeConfirm windows when backgrounded");
assert(bridge.includes("JSONObject.quote(out)"), "callback payload must remain JSON-string escaped");
assert(source.includes("private boolean closing() { return isFinishing() || isDestroyed(); }"), "the bridge must detect Activity teardown");
assert(source.includes("new ArrayBlockingQueue<Runnable>(16)"), "Activity-owned bridge lanes must have a finite queue");
assert(source.includes("new ThreadPoolExecutor.AbortPolicy()"), "a saturated lane must reject instead of running long work on the caller thread");
assert(!source.includes("Executors.newSingleThreadExecutor"), "Core must not retain unbounded single-thread executor queues");
assert(source.includes('deliver(cb, no(closing() ? "Core is closing" : "Core is busy; try again."))'), "queue saturation must return a bounded retryable error");
assert(source.includes("private void queueMaintenance()") && source.includes("maintenance check already queued"), "lifecycle maintenance resubmission must tolerate a full bounded lane");
assert(bridge.includes('if (closing()) return no("Core is closing");'), "synchronous bridge calls must reject teardown");
assert(bridge.includes("if (closing()) return;"), "asynchronous bridge calls must not enqueue work during teardown");
assert(bridge.includes("catch (RejectedExecutionException rejected)"), "executor rejection, including a shutdown race, must be converted into a bridge error");
assert(bridge.includes('deliver(cb, no(closing() ? "Core is closing" : "Core is busy; try again."))'), "the rejection callback must distinguish teardown from queue saturation");

const webSettings = section("        WebSettings s = web.getSettings();", "        web.setWebViewClient");
for (const setting of [
  "setAllowContentAccess(false)",
  "setAllowFileAccessFromFileURLs(false)",
  "setAllowUniversalAccessFromFileURLs(false)",
  "setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW)",
  "setJavaScriptCanOpenWindowsAutomatically(false)",
  "setSupportMultipleWindows(false)",
  "setSafeBrowsingEnabled(true)"
]) assert(webSettings.includes(setting), "missing WebView hardening: " + setting);

const coreInfo = section('                case "core.info": {', "                default:");
assert(coreInfo.includes("Build.VERSION.SDK_INT >= 28"), "version code must use an API 26/27 fallback");
assert(coreInfo.includes("p.getLongVersionCode()") && coreInfo.includes("p.versionCode"), "both modern and legacy package version accessors must be present");

const pairingRoute = section('                case "elev.pairStart": {', '                case "elev.reconnect":');
assert(pairingRoute.includes("pairingListener = listener;") && pairingRoute.includes("PairNotify.listener = listener;"), "the active Activity must own its pairing listener");
assert(pairingRoute.includes("Keep the callback if Settings could not be opened"), "manual Settings fallback must retain the pairing callback");
assert(pairingRoute.indexOf("Build.VERSION.SDK_INT >= 33") >= 0, "Android 13+ notification permission must be checked before pairing");
assert(pairingRoute.indexOf("checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)") >= 0, "pairing must check notification permission before relying on RemoteInput");
assert(pairingRoute.indexOf("askFor(android.Manifest.permission.POST_NOTIFICATIONS") >= 0, "pairing must request notification permission when missing");
const asked = section("    @Override public void onRequestPermissionsResult(", "    /* Termux ran the line");
assert((source.match(/requestPermissions\(new String/g) || []).length === 1 && asked.includes("ACTION_APPLICATION_DETAILS_SETTINGS"), "a permission Android no longer asks for opens its page: every ask goes through askFor");
const destroy = section("    @Override protected void onDestroy()", "    /* Back goes to the page first");
assert(destroy.includes("if (PairNotify.listener == pairingListener) PairNotify.listener = null;"), "destroyed Activity must release only its own pairing listener");
assert(destroy.includes("WebView doomed = web;") && destroy.includes("web = null;"), "destroy must invalidate the Activity's WebView reference before teardown");
assert(destroy.includes("doomed.stopLoading()") && destroy.includes("parent instanceof ViewGroup") && destroy.includes("removeView(doomed)") && destroy.includes("doomed.destroy()"), "destroy must stop, detach and destroy the WebView");

const pairNotify = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/PairNotify.java"), "utf8");
assert(pairNotify.includes("Build.VERSION.SDK_INT >= 33"), "dynamic receiver registration must branch at API 33");
assert(pairNotify.includes("Context.RECEIVER_NOT_EXPORTED"), "API 33+ pairing receiver must be non-exported");
assert(pairNotify.includes('a.registerReceiver(r, filter, "com.meridian.permission.CORE", null)'), "pre-33 pairing receiver must be protected by the signature permission");
assert(pairNotify.includes("if (!register(a)) return"), "pairing must report receiver registration failure instead of silently opening Settings");
assert(pairNotify.includes("static boolean show("), "notification display must report whether the pairing UI was actually shown");
assert(pairNotify.includes("manager.areNotificationsEnabled()"), "pairing must detect app-level notification blocking");
assert(pairNotify.includes("current.getImportance() == NotificationManager.IMPORTANCE_NONE"), "pairing must detect a user-disabled notification channel");
assert(pairNotify.includes("pairing notification could not be shown"), "notification delivery failures must be logged");
assert(pairNotify.includes("if (!show(a, \"Meridian pairing\""), "pairing must stop before opening Settings when its RemoteInput notification cannot be shown");

const manifest = fs.readFileSync(path.resolve(__dirname, "../src/android/AndroidManifest.xml"), "utf8");
assert(manifest.includes('<permission android:name="com.meridian.permission.CORE" android:protectionLevel="signature"/>'), "the legacy pairing receiver permission must be signature-protected");
assert(manifest.includes('<uses-permission android:name="com.meridian.permission.CORE"/>'), "Core must hold the signature permission used to protect its legacy pairing receiver");


const widget = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/AuroraWidget.java"), "utf8");
const ports = fs.readFileSync(path.resolve(__dirname, "../../../bus/ports/src/main/java/meridian/bus/ports/Ports.java"), "utf8");
assert(widget.includes('import meridian.bus.ports.Ports;'), "widget must use the generated port registry");
assert(widget.includes('MAIN_PORT = Ports.named("main")'), "widget main model port must come from generated topology");
assert(!/MAIN_PORT\s*=\s*\d+/.test(widget), "widget must not hardcode a model port number");
assert(ports.includes('public static int named(String name)'), "generated port registry must expose named model lookup");
assert(widget.includes("goAsync()") && widget.includes("finally { done.finish(); }"), "widget refresh must finish its asynchronous broadcast on every path");
assert(widget.includes("PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT"), "widget activity PendingIntent must be immutable");
assert(widget.includes("new Intent(REFRESH).setPackage(c.getPackageName())"), "widget refresh broadcast must be package-scoped");
const tile = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/AuroraTile.java"), "utf8");
assert(tile.includes("if (Build.VERSION.SDK_INT >= 34)"), "Android 14+ tile collapse must use the PendingIntent overload");
assert(tile.includes("startActivityAndCollapse(PendingIntent.getActivity"), "Android 14+ tile must collapse with a PendingIntent");
assert(tile.includes("if (isLocked()) unlockAndRun(go); else go.run();"), "locked devices must unlock before opening Aurora");
const opener = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/AuroraOpen.java"), "utf8");
assert(opener.includes("\"com.meridian.chat\", \"com.meridian.parallel\", \"com.meridian.shell.gaming\", \"com.meridian.nullcloud\""), "Aurora opener must preserve the documented host order");
assert(opener.includes("else i.setClass(this, CoreActivity.class);"), "Aurora opener must fall back to Core when no host is installed");
assert(opener.includes("catch (Exception e)"), "Aurora opener must handle a host that cannot be launched");
assert(manifest.includes("android.permission.BIND_QUICK_SETTINGS_TILE"), "tile service must be protected by BIND_QUICK_SETTINGS_TILE");
assert(manifest.includes("android:name=\"com.meridian.core.AuroraOpen\""), "manifest must declare AuroraOpen");


/* Composition root and cross-station contracts: verify Core consumes the owners rather than cloning them. */
const coreApp = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/CoreApp.java"), "utf8");
assert(coreApp.includes("attachBaseContext(Context base)") && coreApp.includes("wire(this);"), "Core composition must be wired before providers are used");
assert(coreApp.includes('step("LedgerApi.install"') && coreApp.includes('step("Survival.install"'), "Core must install the existing ledger and Mind write gate before dependent parts");
assert(coreApp.includes('FamilyDataProvider.extend("mind."') && coreApp.includes("MindApi.handle(app, method, x, caller)"), "Core must route Mind methods to the existing Mind owner");
assert(coreApp.includes('MirrorApi.rows("cards"') && coreApp.includes('MirrorApi.text("trust"'), "Core mirror must read existing cards and Trust Ledger sources");
assert(coreApp.includes("MemoryGovernor.init(this)") && coreApp.includes("Caretaker.schedule(this)"), "Core onCreate must initialize the existing memory and caretaker services");

const setup = fs.readFileSync(path.resolve(__dirname, "../../../update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java"), "utf8");
assert(setup.includes('jobDoc(c, "termux-connect-", "echo MERIDIAN_OK", 45_000, false)'), "Termux connect must use the bounded real RUN_COMMAND handshake");
assert(setup.includes("if (!permitted(c))") && setup.includes('contains("MERIDIAN_OK")'), "Termux permission alone must not count as a successful connection");
assert(setup.includes('putExtra("kind", "termux")') && setup.includes('putExtra("stream", stream)'), "setup jobs must use Core WorkService rather than a second Termux runner");

const termuxRunner = fs.readFileSync(path.resolve(__dirname, "../../../core/work/src/android/java/com/meridian/core/work/TermuxRunner.java"), "utf8");
assert(termuxRunner.includes("RunCommand.ACTION") && termuxRunner.includes("RunCommand.PATH") && termuxRunner.includes("RunCommand.ARGUMENTS"), "TermuxRunner must use the shared RUN_COMMAND contract");
assert(termuxRunner.includes('"com.termux.RUN_COMMAND_PENDING_INTENT"') && termuxRunner.includes("PendingIntent.FLAG_MUTABLE"), "Termux result PendingIntent must permit Termux to return its result");
const termuxDone = fs.readFileSync(path.resolve(__dirname, "../../../core/work/src/android/java/com/meridian/core/work/TermuxDone.java"), "utf8");
assert(termuxDone.includes("RunCommand.RESULT") && termuxDone.includes("RunCommand.RESULT_LONG") && termuxDone.includes("RunCommand.read"), "TermuxDone must decode both documented result bundles");
assert(termuxDone.includes('WorkService.put(c, app, id, ran ? "done" : "error"'), "Termux results must return through Core's existing work record");

const elevationService = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/java/com/meridian/core/elevation/ElevationService.java"), "utf8");
assert(elevationService.includes('checkCallingOrSelfPermission("com.meridian.permission.ELEVATION")'), "Elevation Binder calls must enforce the signature permission");
assert(elevationService.includes("ElevationPolicy.coreOnly(Binder.getCallingUid(), android.os.Process.myUid())") && elevationService.includes("runCommand is only for Meridian Core itself"), "raw runCommand must be restricted to Core's own UID by the shared elevation policy");
assert(elevationService.includes("runOp(") && elevationService.includes("runConfirmed("), "family clients must use typed or explicitly confirmed operations");
const elevation = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/java/com/meridian/core/elevation/Elevation.java"), "utf8");
assert(elevation.includes("new PairingSession(app, manager)") && /\w+\.pairWithCode\(code, 30_000L/.test(elevation), "Elevation must delegate wireless pairing to the existing session");
const pairingSession = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/java/com/meridian/core/elevation/pair/PairingSession.java"), "utf8");
assert(pairingSession.includes('code.matches("\\\\d{6}")') && pairingSession.includes("AdbMdns.SERVICE_TYPE_TLS_PAIRING"), "pairing must validate the six-digit code and discover the pairing service");
assert(pairingSession.includes("discovery.start()") && pairingSession.includes("discovery.stop()") && /manager\.pair\(host,\s*port,\s*code,\s*pairingEpoch\)/.test(pairingSession), "pairing must use mDNS discovery and the existing epoch-guarded ADB pairing manager");
const pairingAuth = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/java/io/github/muntashirakon/adb/PairingAuthCtx.java"), "utf8");
assert(pairingAuth.includes("new Spake2Context") && pairingAuth.includes("mSpake2Ctx.destroy()") && pairingAuth.includes("Arrays.fill(mSecretKey"), "SPAKE2 context and derived secret are destroyed on normal pairing cleanup");
const spake = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/java/com/meridian/core/elevation/crypto/Spake2Context.java"), "utf8");
assert(spake.includes('System.loadLibrary("meridian_spake2")') && spake.includes("nativeFree(handle)") && spake.includes("handle = 0"), "SPAKE2 JNI handle must be released and invalidated");
const nativeSpake = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/cpp/spake2_jni.cpp"), "utf8");
assert(nativeSpake.includes("SPAKE2_generate_msg") && nativeSpake.includes("SPAKE2_process_msg") && nativeSpake.includes("OPENSSL_cleanse(key"), "native SPAKE2 must use BoringSSL and cleanse the derived key buffer");
const pairingConnection = fs.readFileSync(path.resolve(__dirname, "../../../phone/elevation/src/android/java/io/github/muntashirakon/adb/PairingConnectionCtx.java"), "utf8");
const detachedAuth = pairingConnection.match(/(\w+)\s*=\s*mPairingAuthCtx;\s*mPairingAuthCtx\s*=\s*null;/);
assert(detachedAuth && pairingConnection.includes("if (" + detachedAuth[1] + " != null) " + detachedAuth[1] + ".destroy();"), "ADB pairing connection must detach and destroy the SPAKE2 auth context on connection cleanup");


/* Every literal page call/start must have a native route; every start target must be classified long-running. */
const corePageFiles = ["core-page.js", "core-models.js", "core-claude.js", "core-fold.js", "core-apps.js", "core-health.js", "core-what.js", "core-theme-studio.js", "mock-core.js"];
const directCalls = new Set();
const directStarts = new Set();
for (const file of corePageFiles) {
  const pageSource = fs.readFileSync(path.resolve(__dirname, "../web/" + file), "utf8");
  for (const match of pageSource.matchAll(/\bcall\(\s*["']([^"']+)["']/g)) directCalls.add(match[1]);
  for (const match of pageSource.matchAll(/\bstart\(\s*["']([^"']+)["']/g)) directStarts.add(match[1]);
}
const nativeRoutes = new Set([...source.matchAll(/case\s+"([^"]+)"\s*:/g)].map((match) => match[1]));
for (const method of [...directCalls, ...directStarts]) assert(nativeRoutes.has(method), "Core page method has no native route: " + method);
/* every literal page method has its schema in NativeConfirm (front/shell), where the bridge's verdicts are made */
const confirmSrc = fs.readFileSync(path.resolve(__dirname, "../../shell/src/main/java/com/meridian/shell/NativeConfirm.java"), "utf8");
for (const method of [...directCalls, ...directStarts]) assert(confirmSrc.includes('"' + method + '"'), "Core page method has no schema in NativeConfirm: " + method);
const longRoutes = section("    static boolean isLong(String m)", "    private final class Bridge");
assert(longRoutes.includes('"net.probe".equals(m)'), "network probe must use the asynchronous worker bridge");

/* Hard offline is a real Android VPN lifecycle, never a persisted preference pretending to be enforcement. */
const vpnActivity = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/CoreActivity.java"), "utf8");
const vpnApp = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/CoreApp.java"), "utf8");
const vpnSettings = fs.readFileSync(path.resolve(__dirname, "../../../core/settings/src/android/java/com/meridian/core/settings/SettingsApi.java"), "utf8");
const vpnPage = fs.readFileSync(path.resolve(__dirname, "../web/core-page.js"), "utf8");
const vpnService = fs.readFileSync(path.resolve(__dirname, "../../../phone/net-switch/src/android/java/com/meridian/core/vpn/CoreVpn.java"), "utf8");
const vpnManifest = fs.readFileSync(path.resolve(__dirname, "../src/android/AndroidManifest.xml"), "utf8");
assert(vpnActivity.includes('case "net.hard.state"') && vpnActivity.includes('case "net.hard.enable"') && vpnActivity.includes('case "net.hard.disable"'),
  "Core exposes hard-offline state, enable and disable routes");
assert(vpnActivity.includes("VpnService.prepare(this)") && vpnActivity.includes("startActivityForResult(consent, REQUEST_HARD_VPN)"),
  "enabling hard offline must obtain Android VPN consent before starting the service");
assert(vpnActivity.includes("onActivityResult(int requestCode, int resultCode, Intent data)") && vpnActivity.includes("resultCode == RESULT_OK"),
  "only Android's granted consent result may start the VPN");
assert(vpnActivity.includes("CoreVpn.start(getApplicationContext())") && vpnActivity.includes("CoreVpn.stop(c)"),
  "Core owns the VPN service start and stop calls");
assert(vpnService.includes("VpnService.prepare(this) != null") && vpnService.indexOf("VpnService.prepare(this) != null") < vpnService.indexOf("if (tun == null) open()"),
  "the VPN service itself refuses to establish a tunnel without Android consent");
assert(vpnService.includes('b.addAddress("fd15:215::1", 128);') && vpnService.includes('b.addRoute("::", 0);')
  && vpnService.indexOf('b.addRoute("::", 0);') < vpnService.indexOf("tun = b.establish()"),
  "IPv6 address and default route must be installed before establishing the hard-offline tunnel");
assert(!vpnService.includes("an address was not added to the tunnel") && !vpnService.includes("a private range was not excluded"),
  "IPv6 routing and Android 13+ local exclusions must fail the tunnel rather than silently establish a degraded route set");
assert(vpnService.includes("promoteToForeground()") && vpnService.includes("startForeground(NOTIFICATION, notification")
  && vpnService.includes("setOngoing(true)") && vpnService.includes("stopForeground(true)"),
  "the VPN service remains a foreground service with an ongoing notification and removes it on stop/revoke");
assert(vpnManifest.includes("android:foregroundServiceType=\"systemExempted\"")
  && vpnManifest.includes("android.permission.FOREGROUND_SERVICE_SYSTEM_EXEMPTED"),
  "the VPN foreground service declares the Android 14 system-exempted type and permission");
assert(vpnManifest.includes('android.net.VpnService.SUPPORTS_ALWAYS_ON" android:value="false"'),
  "the manually consented hard-offline service opts out of unsupported system always-on mode");
assert(vpnApp.includes("CoreVpn.onChange(on -> SettingsApi.setHardOffline(app, on))"),
  "Core records the VPN service's observed state, not the requested preference");
assert(vpnSettings.includes("observed Android VPN service state") && vpnSettings.includes("containsKey(\"hard\")")
  && vpnSettings.includes("hard offline is controlled by Core's Android VPN consent and service lifecycle"),
  "the shared settings API refuses direct writes to the hard-offline bit");
assert(vpnPage.includes('data-hard-enable="1"') && vpnPage.includes('data-hard-disable="1"')
  && vpnPage.includes("It takes the place of another VPN while it is on"),
  "Core's Network panel exposes explicit enable/disable controls and warns that Android allows one VPN");

assert(!answer.includes('case "board.peek":'), "removed unused bridge method board.peek must stay removed");
assert(!answer.includes('case "journal.find":'), "removed duplicate bridge method journal.find must stay removed");
for (const method of directStarts) assert(longRoutes.includes('"' + method + '"'), "Core page start target is not classified long-running: " + method);
/* Guard the actual checked-in page inventory; every literal method above is also verified against a native route. */
assert(directCalls.size >= 24 && directStarts.size >= 26, "Core bridge inventory must include the complete literal page call/start surface");


/* Self-Test in Core's System tab starts the exact same run as the SELFTEST intent (CoreActivity.selfTestStart). */
const selfTestRunSrc = fs.readFileSync(path.resolve(__dirname, "../../../update/setup/src/android/java/com/meridian/core/setup/SelfTestRun.java"), "utf8");
assert(source.includes('case "selftest.state":') && source.includes('case "selftest.start":'),
  "CoreActivity exposes selftest.state and selftest.start bridge routes");
const selfTestStartRoute = source.slice(source.indexOf('case "selftest.start":'), source.indexOf('case "selftest.start":') + 400);
assert(selfTestStartRoute.includes("selfTestStart("),
  "selftest.start bridge route reuses CoreActivity.selfTestStart");
assert(longRoutes.includes('"selftest.start".equals(m)'),
  "selftest.start must use the asynchronous worker bridge");
const selfTestStartMethod = section("    private boolean selfTestStart(", "    /* Lifecycle callbacks");
assert(selfTestStartMethod.includes("runOnUiThread(") && selfTestStartMethod.includes("SelfTestRun.start("),
  "CoreActivity.selfTestStart posts its Toast on the UI thread so bridge callers never crash off-looper");
assert(selfTestRunSrc.includes("public static JSONObject state(Context c)"),
  "SelfTestRun exposes structured state (running, size, reportPath, downloadPath, result) for Core's page");

console.log("Core Android contract: PASS (bridge bounds, WebView hardening, API compatibility, pairing permission/receiver/lifecycle and notification-delivery checks, generated widget port, widget PendingIntent lifecycle, Aurora routing, Core composition, Termux RUN_COMMAND, Elevation Binder, SPAKE2 and full page-route inventory)");
