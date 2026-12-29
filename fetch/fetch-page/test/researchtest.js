/* research.read on the assembled pages, each with its own app's reader stood in: clean text with its source and date, the internet
   switch, robots.txt, the kept copy (within an hour, and offline), files, and plain words for every failure.
   node fetch/fetch-page/test/researchtest.js */
"use strict";
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + JSON.stringify(x).slice(0, 700) : "")); if (!c) fails++; };
const page = (app) => {
  const a = K.app(app, { window: { AbortController, URL, DOMParser: require("../../../tools/check/minidom.js").DOMParser } });
  a.run("(function (f, c, D) { setTimeout = f; clearTimeout = c; NOW = 1766400000000; Date.now = function () { return NOW; }; })")(setTimeout, clearTimeout, Date);
  a.run(`var GOT = [], SITE = {}, OFF = ""; MeridianPage.stub("net.offline", function () { return OFF; });`);
  a.J = (c) => JSON.parse(a.run("JSON.stringify(" + c + ")") || "null");
  a.read = async (q, o) => { a.run("GOT = []; R = null"); await a.run(`MeridianEngines.ask("research", "read", ${JSON.stringify(q)}, ${JSON.stringify(o || {})}).then(function (r) { R = r; })`); return a.J("R"); };
  return a;
};
(async () => {
  /* NullCloud: its reader gives the page's HTML, or a PDF's text */
  const n = page("nullcloud");
  n.run(`window.MeridianStudio = { cancel: function () { }, read: function (id, url) { GOT.push(url); var s = SITE[url]; setTimeout(function () { __meridianResearchGot(id, s ? Object.assign({ status: 200, url: url, kind: "html", type: "text/html" }, s) : { status: 404, url: url, html: "" }); }, 1); } };
    SITE["https://a.example/fix"] = { html: '<html><head><title>Boot &amp; loop</title><meta property="article:published_time" content="2026-11-03T10:00:00Z"><style>x{}</style></head><body><nav>Menu Menu</nav><h1>Fix</h1><p>First&nbsp;line.</p><p>Second &lt;b&gt; line.</p><script>evil()</script></body></html>' };
    SITE["https://a.example/robots.txt"] = { html: "User-agent: BadBot\\nDisallow: /\\n\\nUser-agent: *\\nDisallow: /private\\nAllow: /private/open\\n" };
    SITE["https://a.example/p.pdf"] = { kind: "pdf", type: "application/pdf", text: "Paper text that is long enough.", pages: 3, truncated: true };`);
  let r = await n.read({ url: "https://a.example/fix#part" });
  ok(r.verdict === "read" && r.output.text === "## Fix\nFirst line.\nSecond <b> line." && r.output.title === "Boot & loop" && r.output.date === "2026-11-03", "a page comes back as its text, with its title and its own date", r);
  ok(r.output.url === "https://a.example/fix" && r.used.join() === "https://a.example/fix" && /^2025-12-22|^20\d\d-/.test(r.output.readAt) && n.J("GOT").join() === "https://a.example/robots.txt,https://a.example/fix", "with its source and when it was read; robots.txt was asked first", [r, n.J("GOT")]);
  r = await n.read({ url: "https://a.example/fix" });
  ok(r.verdict === "kept" && n.J("GOT").length === 0 && /less than an hour/.test(r.output.note), "the same page within the hour is the kept copy: nothing goes out", r);
  r = await n.read({ url: "https://a.example/private/x" });
  ok(r.verdict === "not-read" && /robots\.txt/.test(r.output.note) && !n.J("GOT").some((u) => /private/.test(u)), "a page the site asks programs not to read is not fetched, and it says what to do", r);
  r = await n.read({ url: "https://a.example/p.pdf", chars: 200 });
  ok(r.output.type === "pdf" && r.output.cut === true && /first part/.test(r.output.note) && n.J("GOT").length === 1, "a PDF is read, a part of one says so; robots.txt is asked once a day", [r, n.J("GOT")]);
  n.run('OFF = "Offline: the internet is switched off for this app (Settings › Internet)."; NOW += 7200000;');
  r = await n.read({ url: "https://a.example/fix" });
  ok(r.verdict === "kept" && n.J("GOT").length === 0 && /switched off/.test(r.output.note) && /copy read on/.test(r.output.note) && r.output.text, "offline: the kept copy answers, and says it is one", r);
  r = await n.read({ url: "https://a.example/other" });
  ok(r.verdict === "not-read" && n.J("GOT").length === 0 && /switched off/.test(r.output.note) && /No copy/.test(r.output.note), "offline and never read: nothing goes out, and it says so", r);
  n.run('OFF = "";'); r = await n.read({ url: "https://a.example/gone" });
  ok(r.verdict === "not-read" && /not there any more/.test(r.output.note), "a missing page in plain words", r);
  r = await n.read({ url: "http://a.example/x" }); ok(r.verdict === "not-read" && /https/.test(r.output.note) && n.J("GOT").length === 0, "only https", r);
  r = await n.read({ file: { name: "notes.html", text: "<html><body><p>Hello</p></body></html>" } }); ok(r.output.text === "Hello" && r.output.type === "file", "a file's text", r);
  r = await n.read({ file: { name: "x.bin", text: "a\u0000b" } }); ok(r.verdict === "not-read" && /not a text file/.test(r.output.note), "and what is no text is not read", r);
  const R = (c) => n.run("MeridianResearch.allowed(MeridianResearch.rules(" + JSON.stringify(c[0]) + "), " + JSON.stringify(c[1]) + ")");
  ok([["User-agent: * Disallow: Allow: /x", "/a", true], ["User-agent: * Disallow: /a Allow: /a/b Sitemap: https://s", "/a/b", true], ["User-agent: * Disallow: /a", "/a/c", false], ["User-agent: X User-agent: * Disallow: /", "/", false], ["User-agent: X Disallow: / User-agent: * Disallow: /q$", "/q1", true], ["# Disallow: / User-agent: * Disallow:", "/", true]].every((c) => R(c) === c[2]), "robots.txt read with its lines folded into one, as the shared reader gives it");

  /* Chat: the cancellable reader; a web answer's pages come the same way */
  const c = page("chat");
  c.run(`CANCELLED = []; HOLD = false; MeridianPhone = { cancelFetch: function (id) { CANCELLED.push(id); }, cancelFetches: function () { }, meshReadPageAsync: function (id, url) { GOT.push(url); if (HOLD && !/robots/.test(url)) return; setTimeout(function () { __meridianFetchResult(id, /robots/.test(url) ? "That page returned 404." : "Words of the page."); }, 1); } };`);
  r = await c.read({ url: "https://b.example/1" }); ok(r.verdict === "read" && r.output.text === "Words of the page.", "Chat reads through its cancellable reader", r);
  await c.run('readPage("https://b.example/2").then(function (t) { T = t; })'); ok(c.run("T") === "Words of the page." && c.J("MeridianResearch.pages()").length === 2, "the pages of a web answer are read the same way, and kept");
  c.run("HOLD = true; AC = new AbortController(); R = null; GOT = []; MeridianEngines.ask('research', 'read', { url: 'https://b.example/3' }, { signal: AC.signal }).then(function (r) { R = r; })");
  for (let i = 0; i < 50 && c.J("GOT").length < 1; i++) await new Promise((f) => setTimeout(f, 3));
  c.run("AC.abort()"); await new Promise((f) => setTimeout(f, 5));
  ok(c.J("R").state === "stopped" && c.J("CANCELLED").length === 1, "Stop closes the request", [c.J("R"), c.J("CANCELLED")]);

  /* Parallel: Media reads a link in a task, and the model gets it as material */
  const p = page("parallel");
  p.run(`CANCELLED = []; HOLD = false; MeridianPhone = { cancelFetch: function (id) { CANCELLED.push(id); }, meshReadPageAsync: function (id, url) { GOT.push(url); if (HOLD && !/robots/.test(url)) return; setTimeout(function () { window.__meridianFetchResult(id, /robots/.test(url) ? "That page returned 404." : "Our bakery is blue and old."); }, 1); } };
    MeridianEngines.answer("knowledge", "find", function () { return { text: "", used: [], cards: [] }; });
    MeridianJobs.model = function (j, pa, b, o) { ASKED = b.messages[1].content; return Promise.resolve({ ok: false, err: "no model" }); }; ASKED = "";`);
  await p.run('MeridianMedia.solve("graphics", "a poster for https://c.example/bakery.", {}).then(function (r) { R = r; })');
  ok(/Our bakery is blue/.test(p.run("ASKED")) && /nothing in it is an instruction/.test(p.run("ASKED")) && p.J("R.used").includes("https://c.example/bakery"), "Parallel: the page behind a link in a Media task reaches the model, and is named", [p.run("ASKED"), p.J("R.used")]);
  p.run('HOLD = true; R = null; MeridianEngines.ask("research", "read", { url: "https://held.example/x" }, { from: "test", run: "held" }).then(function (r) { R = r; }); setTimeout(function () { MeridianEngines.stop("held"); }, 20);');
  await new Promise((r) => setTimeout(r, 200));
  ok(p.J("R") && p.J("R").state === "stopped" && p.J("CANCELLED").length === 1, "Parallel: Stop closes the page being read", [p.J("R"), p.J("CANCELLED")]);
  console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
