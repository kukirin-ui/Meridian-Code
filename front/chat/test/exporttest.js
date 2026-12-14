/* Export a chat as Markdown (chat-front-chat.js chatMarkdown, exportChat): the title, each message and answer with who and
   when, the attached files' names; the file goes out only through Android's share sheet (front/shell ShareOut).
   node tools/check/test_stations.js front/chat */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };
const a = K.app("chat");
a.ctx.btoa = (s) => Buffer.from(s, "binary").toString("base64");   /* the stand-in page has no btoa of its own */
const ts = new Date(2026, 11, 13, 11, 40).getTime();
a.run("window.__c = { id: 'c1', title: 'Čevapi i kôd', messages: [" +
  "{ role: 'user', content: 'full prompt with hidden context', shown: 'Kako popraviti calc.py?', ts: " + ts + ", att: [{ name: 'calc.py' }] }," +
  "{ role: 'tool', content: 'secret tool output', ts: " + ts + " }," +
  "{ role: 'assistant', content: 'Promijeni `a - b` u `a + b`.', seat: 'Master', ts: " + (ts + 60000) + " }] }");
const md = a.run("chatMarkdown(window.__c, " + ts + ")");
const L = md.split("\n");
ok(L[0] === "# Čevapi i kôd" && L[2] === "_Exported from Meridian Chat, 2026-12-13 11:40._", "it opens with the chat's title and when it was exported", L.slice(0, 3).join(" | "));
ok(md.includes("**You** · 2026-12-13 11:40\n\nKako popraviti calc.py?\n\n_Attached: calc.py_"), "your message as you saw it, with its time and the files it carried", md);
ok(!md.includes("hidden context") && !md.includes("secret tool output"), "the hidden context and tool output stay out");
ok(md.includes("**Meridian (Master)** · 2026-12-13 11:41\n\nPromijeni `a - b` u `a + b`."), "each answer with who answered and when");
a.run("chats.unshift(window.__c); window.__sent = []; window.__toast = []; window.toast = function (m) { window.__toast.push(m); };");
a.run("delete window.MeridianShareOut; exportChat('c1')");
ok(/Export works in the app/.test(a.run("window.__toast.join('|')")), "in a browser it says export works in the app");
a.run("window.MeridianShareOut = { file: function (n, m, b) { window.__sent.push([n, m, b]); return 'ok'; } }; exportChat('c1')");
const sent = JSON.parse(a.run("JSON.stringify(window.__sent)"));
ok(sent.length === 1 && sent[0][0] === "Čevapi i kôd.md" && sent[0][1] === "text/markdown", "Export shares one Markdown file named after the chat", JSON.stringify(sent.map((x) => x[0])));
ok(Buffer.from(sent[0][2], "base64").toString("utf8").startsWith("# Čevapi i kôd\n"), "the file is the Markdown, Croatian letters kept");
ok(/data-xexp="' \+ esc\(c\.id\) \+ '">' \+ svg\("doc"\) \+ 'Export<\/button>/.test(require("fs").readFileSync(require("path").join(__dirname, "..", "web", "chat-front-chat.js"), "utf8")), "the chat's menu (long-press it in the list) has Export");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
