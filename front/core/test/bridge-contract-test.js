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
assert(source.includes('method.matches("[A-Za-z][A-Za-z0-9_.-]*")'), "method names must use the bridge identifier grammar");
assert(source.includes('cb.matches("[A-Za-z0-9_]+")'), "callback names must use the safe identifier grammar");

const answer = section("    String answer(String method, String argsJson)", "    static boolean isLong(String m)");
assert(answer.indexOf("validBridgeMethod(method)") >= 0, "answer must validate the method");
assert(answer.indexOf("validBridgeArgs(argsJson)") >= 0, "answer must validate argument size");
assert(answer.indexOf("validBridgeArgs(argsJson)") < answer.indexOf("new JSONObject(argsJson)"), "argument bounds must be checked before JSON parsing");

const bridge = section("    private final class Bridge", "\n}");
assert(bridge.includes("if (!validBridgeCallback(cb)) return;"), "start must reject invalid callback identifiers");
assert(bridge.includes('deliver(cb, no("invalid bridge method"))'), "start must return validation errors through its callback");
assert(bridge.includes('deliver(cb, no("bridge arguments are too large"))'), "start must return size errors through its callback");
assert(bridge.includes("JSONObject.quote(out)"), "callback payload must remain JSON-string escaped");
assert(source.includes("private boolean closing() { return isFinishing() || isDestroyed(); }"), "the bridge must detect Activity teardown");
assert(bridge.includes('if (closing()) return no("Core is closing");'), "synchronous bridge calls must reject teardown");
assert(bridge.includes("if (closing()) return;"), "asynchronous bridge calls must not enqueue work during teardown");
assert(bridge.includes("catch (RejectedExecutionException closing)"), "a shutdown race must be converted into a bridge error");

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
const destroy = section("    @Override protected void onDestroy()", "    /* before Android 13");
assert(destroy.includes("if (PairNotify.listener == pairingListener) PairNotify.listener = null;"), "destroyed Activity must release only its own pairing listener");

const pairNotify = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/PairNotify.java"), "utf8");
assert(pairNotify.includes("Build.VERSION.SDK_INT >= 33"), "dynamic receiver registration must branch at API 33");
assert(pairNotify.includes("Context.RECEIVER_NOT_EXPORTED"), "API 33+ pairing receiver must be non-exported");
assert(pairNotify.includes('a.registerReceiver(r, filter, "com.meridian.permission.CORE", null)'), "pre-33 pairing receiver must be protected by the signature permission");
assert(pairNotify.includes("if (!register(a)) return"), "pairing must report receiver registration failure instead of silently opening Settings");

const manifest = fs.readFileSync(path.resolve(__dirname, "../src/android/AndroidManifest.xml"), "utf8");
assert(manifest.includes('<permission android:name="com.meridian.permission.CORE" android:protectionLevel="signature"/>'), "the legacy pairing receiver permission must be signature-protected");
assert(manifest.includes('<uses-permission android:name="com.meridian.permission.CORE"/>'), "Core must hold the signature permission used to protect its legacy pairing receiver");


const widget = fs.readFileSync(path.resolve(__dirname, "../src/android/java/com/meridian/core/AuroraWidget.java"), "utf8");
const ports = fs.readFileSync(path.resolve(__dirname, "../../../bus/ports/src/main/java/meridian/bus/ports/Ports.java"), "utf8");
assert(widget.includes('import meridian.bus.ports.Ports;'), "widget must use the generated port registry");
assert(widget.includes('MAIN_PORT = Ports.named("main")'), "widget main model port must come from generated topology");
assert(!/MAIN_PORT\\s*=\\s*\\d+/.test(widget), "widget must not hardcode a model port number");
assert(ports.includes('public static int named(String name)'), "generated port registry must expose named model lookup");

console.log("Core Android contract: PASS (bridge bounds, WebView hardening, API 26-27 version fallback, API 26-32 protected receiver registration, API 33+ non-exported receiver, and Activity-owned pairing listener cleanup)");
