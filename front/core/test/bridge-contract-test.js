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

console.log("Core Android bridge contract: PASS (input bounds, callback validation, safe result encoding, WebView origin/network settings)");
