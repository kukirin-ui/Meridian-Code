"use strict";
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..", "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const page = read("front/shell/src/android/java/meridian/front/shell/Page.java");
const host = read("front/shell/src/android/java/com/meridian/shell/MainActivity.java");
const deck = read("front/chat/src/android/java/com/meridian/shell/Deck.java");
const fetches = read("fetch/fetch-page/src/android/java/meridian/fetch/page/PageFetches.java"), parallel = read("front/parallel/src/android/java/com/meridian/shell/ParallelPhone.java");
const chat = read("front/chat/src/android/java/meridian/front/chat/ChatShell.java");
const fetch = read("fetch/fetch-page/web/chat-fetch-fetch-page.js");
const agent = read("agent/turn/web/chat-agent-turn.js");
const chatFront = read("front/chat/web/chat-front-chat.js");
const phonePage = read("front/chat/web/phone-page.js");
let failed = 0;
function check(ok, name) { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) failed++; }
check(/implements AutoCloseable/.test(page) && /AtomicBoolean closed/.test(page) && /void close\(\)\s*\{\s*closed\.set\(true\)/.test(page),
  "Page has an idempotent close state for its Activity owner");
check(/if \(!alive\(\) \|\| js == null\) return/.test(page) && /act\.runOnUiThread\(\(\) -> \{\s*if \(!alive\(\)\) return/.test(page),
  "Page rejects dead owners before queueing and rechecks after UI-thread dispatch");
check(/!act\.isFinishing\(\) && !act\.isDestroyed\(\)/.test(page),
  "Page liveness includes finishing/destroyed Activity state");
check(/if \(page != null\) page\.close\(\)/.test(host) && /onDestroy\(\)[\s\S]*?page\.close\(\)/.test(host),
  "MainActivity closes Page before dependent bridge teardown");
check(/public void signal\(\) \{ if \(page == null \|\| !page\.alive\(\)\)/.test(host) &&
  /if \(page != null && page\.alive\(\)\) web\.evaluateJavascript/.test(host),
  "network and link notifications suppress callbacks after WebView teardown");
const back = require("fs").readFileSync(require("path").join(__dirname, "../src/android/java/meridian/front/shell/BackGesture.java"), "utf8");
check(/BackGesture\.page\(web, \(\) -> page != null && page\.alive\(\), /.test(host) && /if \(alive\.getAsBoolean\(\) && \(v == null/.test(back),
  "late asynchronous Back result is discarded after the Page has closed");
check(!host.includes("page.close();\\n        if (family") && /page\.close\(\);\s*\n\s*if \(family != null\) family\.close\(\)/.test(host),
  "MainActivity teardown statements are valid separate Java source lines");
check(/webGetAsync/.test(deck) && /meshReadPageAsync/.test(deck) && /meshReadPageAsync/.test(parallel) && /FetchCancellation/.test(fetches),
  "Deck exposes both cancellable asynchronous fetch operations, Parallel the page's");
check(/new LinkedBlockingQueue(?:<>)?\(16\)/.test(fetches) && /pool\.shutdownNow\(\)/.test(fetches) && /fetches\.close\(\)/.test(deck) && /void destroyed\(\) \{ fetches\.close\(\)/.test(parallel),
  "fetch work is bounded and its pool shut down with the page, in Chat and in Parallel");
check(/cancelFetches\(\)/.test(deck) && /token\.cancel\(\)/.test(fetches) && (fetches.match(/Net\.check\(app, url\)/g) || []).length === 2 && !/PageReader\.read/.test(deck + parallel),
  "cancellation closes active request tokens; no app reads a page around the internet switch");
check(/deck = new Deck/.test(chat) && /deck\.close\(\)/.test(chat),
  "ChatShell retains Deck and closes it during Activity teardown");
check(/function bridgeFetch/.test(fetch) && /meshReadPageAsync/.test(fetch) && /webGetAsync/.test(fetch),
  "Chat JavaScript uses Promise-backed asynchronous fetch bridge methods");
check(/async function webSearch/.test(fetch) && /await en\.run\(q\)/.test(fetch) &&
  /async function webBlock/.test(fetch) && /await webSearch\(q\)/.test(fetch) &&
  /await readPage\(r\.items\[i\]\.url\)/.test(fetch),
  "Search and page-reading pipeline awaits asynchronous network operations");
check(/await MeridianEngines\.ask\("research", "web"/.test(agent) && /await webBlock\(q, i\.noCard/.test(fetch),
  "Agent context waits for web research before building model context");
check(/cancelPageFetches\(\)/.test(chatFront),
  "Chat Stop cancels active research fetches");
check(!/pickSend/.test(phonePage),
  "Phone page has no dangling reference to the removed pickSend state");
check(/function page\(\)[\s\S]*?MeridianTW\.nav\(SECS, s, "data-pgsec", "Tweaks"\)/.test(phonePage),
  "Phone page always renders the normal Tweaks navigation after model-picker state removal");
check(/fetchGeneration\+\+/.test(fetch) && /generation !== fetchGeneration/.test(fetch),
  "cancelled research cannot fall through to another search engine or page read");
check(/if \(!userStop && \(await MeridianEngines\.ask\("research", "web"/.test(agent),
  "Agent Turn does not start web research after Stop during its preparation delay");
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
