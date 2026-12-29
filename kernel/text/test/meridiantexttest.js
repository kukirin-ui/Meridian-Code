/* meridian-text.js on the answers and terminal outputs that others show wrong (hard-texts.json), and what must never happen.
   node kernel/text/test/meridiantexttest.js */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const w = {}; w.window = w; vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../web/meridian-text.js"), "utf8"), w);
const T = w.MeridianText, C = JSON.parse(fs.readFileSync(path.join(__dirname, "hard-texts.json"), "utf8"));
let fails = 0; const ok = (c, n, x) => { if (!c) { fails++; console.log("FAIL " + n + "  | " + JSON.stringify(x).slice(0, 600)); } };
C.answers.forEach((x) => { const s = T.split(x.input), h = T.html(s.answer); ok(h === x.html && s.think === (x.think || "") && s.open === !!x.open, x.id, { think: s.think, html: h }); });
C.outputs.forEach((x) => ok(T.screen(x.input).trimEnd() === x.screen, x.id, T.screen(x.input)));
/* safe at every moment it is being written: no tag of the text's own, every tag closed */
const own = /<(?!\/?(?:p|div|span|ol|ul|li|table|thead|tbody|tr|th|td|h[3-6]|pre|code|b|i|s|u|a|br|hr|sub|sup|kbd|mark|blockquote|details|summary)\b)/, closed = (h) => { const st = []; h.replace(/<(\/?)([a-z0-9]+)[^>]*>/g, (m, e, t) => { if (/^(br|hr)$/.test(t)) return ""; if (e) { if (st.pop() !== t) st.push("wrong " + t); } else st.push(t); return ""; }); return !st.length; };
C.answers.forEach((x) => { for (let i = 1; i <= x.input.length; i += 3) { const h = T.html(T.split(x.input.slice(0, i)).answer); if (own.test(h) || !closed(h) || /href="(?!https?:|mailto:)|<[^>]*\son\w+=/.test(h)) { ok(false, x.id + " after " + i + " letters", h); break; } } });
ok(!/href/.test(T.html("[a](javascript:alert(1)) [b](data:text/html,x) [c](//evil)")), "a link is only https, http or mailto");
ok(T.html("**bold *and* more** and snake_case_name, 2*3*4").includes("<b>bold <i>and</i> more</b> and snake_case_name"), "emphasis, and names with underscores stay", T.html("**bold *and* more** and snake_case_name, 2*3*4"));
ok(/<li dir="auto">a<ul><li dir="auto">b<\/li><\/ul><\/li><li dir="auto">c/.test(T.html("1. a\n  - b\n2. c")), "a list indented by two under a number is still its own", T.html("1. a\n  - b\n2. c"));
ok(T.html("- [ ] open\n- [x] done").includes("☐ open") && T.html("- [x] done").includes("☑ done"), "tasks");
const t0 = Date.now(); T.html("*".repeat(20000)); T.html("[".repeat(20000)); T.html("a|".repeat(9000)); T.html("$a ".repeat(9000)); T.html("- x\n".repeat(4000)); T.screen("a\rb".repeat(50000)); ok(Date.now() - t0 < 4000, "never stands still", Date.now() - t0);
console.log(fails ? fails + " failed" : "ok   " + (C.answers.length + C.outputs.length) + " texts and the rest\nall passed"); process.exit(fails ? 1 : 0);
