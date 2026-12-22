/* Chat's configurable web search endpoints enforce HTTPS and forward their exact origin through webGetAsync at runtime. */
"use strict";
const K = require("../../../tools/check/testkit.js");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n, d) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && d !== undefined ? " | " + JSON.stringify(d) : "")); if (!c) fails++; };

(async () => {
  const a = K.app("chat");
  a.run(
    "window.__calls = [];" +
    "window.MeridianOffline = function () { return ''; };" +
    "window.MeridianPhone = Object.assign({}, window.MeridianPhone || {}, {" +
    "  webGetAsync: function (id, url, h, v, origin) {" +
    "    window.__calls.push({ id: id, url: url, h: h, v: v, origin: origin });" +
    "    var p = fetchPending.get(id); if (p) { fetchPending.delete(id); p.resolve(JSON.stringify({ results: [{ title: 'T', url: 'https://example.org', content: 'ok' }] })); }" +
    "  }" +
    "});"
  );

  const readyChecks = JSON.parse(a.run(
    "X.searxUrl = 'http://insecure.local'; var sHttp = ENGINES.searx.ready();" +
    "X.searxUrl = 'https://searx.example.org'; var sHttps = ENGINES.searx.ready();" +
    "X.customUrl = 'http://bad.example/{q}'; var cHttp = ENGINES.custom.ready();" +
    "X.customUrl = 'https://search.example/no-placeholder'; var cNoQ = ENGINES.custom.ready();" +
    "X.customUrl = 'https://search.example/find?q={q}'; var cHttps = ENGINES.custom.ready();" +
    "JSON.stringify({ sHttp: sHttp, sHttps: sHttps, cHttp: cHttp, cNoQ: cNoQ, cHttps: cHttps });"
  ));
  ok(readyChecks.sHttp === false && readyChecks.sHttps === true, "SearXNG runtime ready() requires HTTPS", readyChecks);
  ok(readyChecks.cHttp === false && readyChecks.cNoQ === false && readyChecks.cHttps === true, "Custom search runtime ready() requires HTTPS and {q}", readyChecks);

  await a.run("ENGINES.searx.run('meridian test')");
  await a.run("ENGINES.custom.run('meridian test')");
  const calls = JSON.parse(a.run("JSON.stringify(window.__calls)"));
  ok(calls.length === 2, "both SearXNG and Custom search call webGetAsync through the bridge", calls);
  ok(calls[0] && calls[0].url === "https://searx.example.org/search?format=json&q=meridian%20test" && calls[0].origin === "https://searx.example.org",
    "SearXNG runtime call passes its exact configured HTTPS origin to webGetAsync", calls[0]);
  ok(calls[1] && calls[1].url === "https://search.example/find?q=meridian%20test" && calls[1].origin === "https://search.example/find?q={q}",
    "Custom search runtime call passes its exact configured template origin to webGetAsync", calls[1]);

  const offRes = await a.run("window.MeridianOffline = function () { return 'offline gate'; }; webGet('https://example.com', '', '', 'https://example.com')");
  ok(offRes === "ERR offline gate", "webGet obeys MeridianOffline gate before calling the bridge", offRes);

  /* Native Java bridge contract checks (JVM tests live in fetch/fetch-page/src/test/java) */
  const deck = read("front/chat/src/android/java/com/meridian/shell/Deck.java");
  const webGetJava = read("fetch/fetch-page/src/main/java/meridian/fetch/page/WebGet.java");
  const javaTest = read("fetch/fetch-page/src/test/java/meridian/fetch/page/PageReaderTest.java");
  const hfBridge = read("engine/model-store/src/android/java/meridian/engine/modelstore/HfBridge.java");
  const chatShell = read("front/chat/src/android/java/meridian/front/chat/ChatShell.java");
  const chatClient = read("cloud/complete/src/main/java/meridian/cloud/complete/ChatClient.java");
  const cloudGate = read("cloud/complete/src/android/java/com/meridian/chat/CloudGate.java");

  ok(deck.includes('webGetAsync(String id, String url, String header, String value, String allowedOrigin)') &&
     deck.includes('fetches.get(id, url, header, value, allowedOrigin)') && read("fetch/fetch-page/src/android/java/meridian/fetch/page/PageFetches.java").includes('WebGet.get(url, header, value, allowedOrigin, token)'),
    "Deck forwards the origin to WebGet without changing the fetch cancellation token");
  ok(webGetJava.includes('configuredOrigin.trim().replace("{q}", "query")') && webGetJava.includes('sameOrigin(candidate, configured)'),
    "WebGet parses custom URL templates and compares exact scheme/host/port");
  ok(webGetJava.includes('if (!allowed(u, allowed, configuredOrigin, pinned))'),
    "every redirect is rechecked against the configured origin");
  ok(deck.includes("Net.check(act, url)") && deck.includes('Net.check(act, "https://openrouter.ai/api/v1/models")'),
    "Deck checks the app, family and hard-offline gates before native page fetches and model-catalog requests");
  ok(deck.includes("OnlinePolicy.ONLINE_OFF") && deck.includes('ERR " + String.valueOf(blocked.getMessage())'),
    "online model catalog and synchronous fetch refusals are returned to the page");
  ok(hfBridge.includes("networkAllowed.test(HfClient.BASE)") && chatShell.includes("url -> Net.allowed(act, url)"),
    "Hugging Face model search uses the same injected network gate as Chat");
  ok(chatClient.includes("gateError(base)") && chatClient.includes("OnlinePolicy.OFF_WHY") && chatShell.includes("Net::local"),
    "Chat's direct Agent completion path cannot bypass the online-off policy or local endpoint allowance");
  ok(cloudGate.includes("OnlinePolicy.ONLINE_OFF") && cloudGate.includes("Net.allowed(c, base)"),
    "CloudGate and ChatClient share one online-model policy and the same native network gate");
  ok(javaTest.includes('base + "/search?q={q}"') && javaTest.includes('redirect-search') && javaTest.includes('base.replace("127.0.0.1", "localhost")'),
    "JVM tests cover a configured template, cross-origin redirect, and host mismatch");

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
