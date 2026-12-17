/* Chat's configurable web search endpoints must cross the Android bridge with an exact HTTPS origin. */
"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let fails = 0;
const ok = (c, n) => { console.log((c ? "ok   " : "FAIL ") + n); if (!c) fails++; };
const page = read("fetch/fetch-page/web/chat-fetch-fetch-page.js");
const deck = read("front/chat/src/android/java/com/meridian/shell/Deck.java");
const webGet = read("fetch/fetch-page/src/main/java/meridian/fetch/page/WebGet.java");
const javaTest = read("fetch/fetch-page/src/test/java/meridian/fetch/page/PageReaderTest.java");
try { new Function(page); ok(true, "Chat fetch page script parses"); }
catch (e) { ok(false, "Chat fetch page script parses: " + e.message); }
ok(page.includes('bridgeFetch("webGetAsync", [url, h || "", v || "", allowedOrigin || ""])'),
  "the page sends the configured origin through the async bridge");
ok(page.includes('encodeURIComponent(q), "", "", X.searxUrl)') && page.includes('webGet(u, "", "", X.customUrl)'),
  "SearXNG and Custom requests pass their own configured origin");
ok(page.includes('return /^https:\\/\\//i.test(X.searxUrl || "")') && page.includes('return /^https:\\/\\/.*\\{q\\}/i.test(X.customUrl || "")'),
  "configured search endpoints require HTTPS");
ok(deck.includes('webGetAsync(String id, String url, String header, String value, String allowedOrigin)') &&
   deck.includes('WebGet.get(url, header, value, allowedOrigin, token)'),
  "Deck forwards the origin to WebGet without changing the fetch cancellation token");
ok(webGet.includes('configuredOrigin.trim().replace("{q}", "query")') &&
   webGet.includes('sameOrigin(candidate, configured)'),
  "WebGet parses custom URL templates and compares exact scheme/host/port");
ok(webGet.includes('if (!allowed(u, allowed, configuredOrigin, pinned))'),
  "every redirect is rechecked against the configured origin");
ok(javaTest.includes('base + "/search?q={q}"') &&
   javaTest.includes('redirect-search') &&
   javaTest.includes('base.replace("127.0.0.1", "localhost")'),
  "JVM tests cover a configured template, cross-origin redirect, and host mismatch");
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
