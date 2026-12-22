/* Learn, Scrape and a cut PDF. The page is loaded; fetch and the HTML parser are the edges under test.
   node /tmp/run-cjs.cjs front/nullcloud/test/learntest.js */
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process"), os = require("os");
const K = require("../../../tools/check/testkit.js");
let fails = 0;
const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (!c && x !== undefined ? "  | " + x : "")); if (!c) fails++; };

function el(tag, attrs, kids) {
  const node = { tagName: String(tag || "div").toUpperCase(), attrs: attrs || {}, children: kids || [], parent: null };
  node.getAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; };
  node.closest = function () { return null; };
  node.remove = function () { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); };
  Object.defineProperty(node, "textContent", { get() { return (this.attrs._text || "") + this.children.map((c) => c.textContent).join(""); } });
  node.querySelectorAll = function (sel) {
    if (sel === ":scope > p") return this.children.filter((c) => c.tagName === "P");
    const parts = String(sel).split(",").map((s) => s.trim());
    const out = [];
    (function walk(n) {
      (n.children || []).forEach((c) => {
        if (parts.some((p) => hit(c, p))) out.push(c);
        walk(c);
      });
    })(this);
    return out;
  };
  node.querySelector = function (sel) { return this.querySelectorAll(sel)[0] || null; };
  node.children.forEach((c) => { c.parent = node; });
  return node;
}
function hit(node, sel) {
  const m = String(sel).match(/^(\w+|\*)?(?:\.([-\w]+))?(?:\[([^\]]+)\])?$/);
  if (!m || (!m[1] && !m[2] && !m[3])) return false;
  if (m[1] && m[1] !== "*" && node.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && String(node.attrs.class || "").split(/\s+/).indexOf(m[2]) < 0) return false;
  if (m[3]) {
    const kv = m[3].split("="), key = kv[0], val = kv[1] != null ? kv[1].replace(/^['"]|['"]$/g, "") : null;
    if (node.getAttribute(key) == null) return false;
    if (val != null && node.getAttribute(key) !== val) return false;
  }
  return true;
}
function parseHtml(html) {
  const title = (String(html).match(/<title>([^<]*)<\/title>/i) || [, ""])[1];
  const paras = [];
  const links = [];
  let m;
  const reP = /<p>([\s\S]*?)<\/p>/gi;
  while ((m = reP.exec(html))) paras.push(el("p", { _text: m[1].replace(/<[^>]+>/g, "") }, []));
  const reA = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  while ((m = reA.exec(html))) {
    const href = (m[1].match(/href="([^"]*)"/) || [, ""])[1];
    const cls = (m[1].match(/class="([^"]*)"/) || [, ""])[1];
    links.push(el("a", { href: href, class: cls, _text: m[2].replace(/<[^>]+>/g, "") }, []));
  }
  const article = el("article", {}, paras);
  const body = el("body", {}, [article].concat(links));
  const doc = el("html", {}, [body]);
  doc.title = title;
  doc.body = body;
  return doc;
}

const para = "Copper wire carries current on this phone when the model is local and the layers stay on the device. ";
const article = "<html><head><title>Copper</title></head><body><article>"
  + "<p>" + para.repeat(3) + "</p><p>" + para.repeat(3) + "</p><p>" + para.repeat(3) + "</p>"
  + "</article><a href=\"https://example.com/a?x=1\">other</a><a href=\"https://example.com/a#z\">same</a></body></html>";
const searchOf = (hrefs) => "<html><body>" + hrefs.map((h) => '<a class="result-link" href="' + h + '">Copper</a>').join("") + "</body></html>";

const n = K.app("nullcloud");
n.ctx.URL = URL;
n.ctx.DOMParser = function DOMParser() {};
n.ctx.DOMParser.prototype.parseFromString = function (html) { return parseHtml(html); };

function arm() {
  return n.run("(function () {\n"
    + "window.__gets = []; window.__mode = 'ok'; window.__final = ''; window.__html = " + JSON.stringify(article) + "; window.__parts = {}; window.__search = '';\n"
    + "window.__puts = [];\n"
    + "window.MeridianMind = { available: function () { return true; }, helperOn: function () { return false; }, mirror: function () { return { arms: [] }; },\n"
    + "  rank: function () { return null; }, outcome: function () {}, query: function () { return { hits: [] }; },\n"
    + "  putDoc: function (rec) { __puts.push(rec); return { ok: true, id: 'd' + __puts.length }; } };\n"
    + "window.MeridianStudio = { drop: function () {}, cancel: function () {},\n"
    + "  part: function (id) { return __parts[id] || ''; },\n"
    + "  get: function (id, url) {\n"
    + "    __gets.push(String(url));\n"
    + "    var o = { status: 200, url: url, type: 'text/html', parts: 1 };\n"
    + "    if (/robots\\.txt/.test(url)) { __parts[id] = 'User-agent: *\\nAllow: /\\n'; }\n"
    + "    else if (/duckduckgo/.test(url)) { __parts[id] = __search; }\n"
    + "    else if (__mode === 'stop') { NcStudio.stop(); o.status = 0; o.error = 'Stopped.'; o.parts = 0; }\n"
    + "    else if (__mode === 'cut') { o.truncated = true; __parts[id] = __html; }\n"
    + "    else if (__mode === 'miss') { o.status = 404; o.parts = 0; }\n"
    + "    else { if (__final) o.url = __final; __parts[id] = __html; }\n"
    + "    ncStudioGot(id, o);\n"
    + "  } };\n"
    + "return true;\n"
    + "})()");
}

(async function () {
  ok(n.run("NcStudio.canon('HTTPS://Example.com:443/a#z')") === "https://example.com/a", "scheme, host case, default port and fragment fold");
  ok(n.run("NcStudio.canon('https://example.com/a?x=1')") !== n.run("NcStudio.canon('https://example.com/a?x=2')"), "a different query is a different resource");
  ok(n.run("NcStudio.canon('https://example.com/a')") !== n.run("NcStudio.canon('https://example.com/a/')"), "a trailing slash is a different resource");
  ok(n.run("NcStudio.canon('https://www.example.com/a')") !== n.run("NcStudio.canon('https://example.com/a')"), "www is not removed");
  ok(n.run("NcStudio.canon('https://example.com/a#z')") === n.run("NcStudio.canon('https://example.com/a')"), "a fragment is the same request");

  arm();
  n.run("window.__search = " + JSON.stringify(searchOf(["https://example.com/a#section", "https://EXAMPLE.com/a"])) + ";");
  const dup = await n.run("NcStudio.learn('copper wire').then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; return { ok: r.ok, status: t && t.status, puts: __puts.length, pages: __gets.filter(function (u) { return u.indexOf('example.com/a') >= 0; }).length, trust: __puts[0] && __puts[0].trust }; })");
  ok(dup && dup.ok === true && dup.status === "done" && dup.puts === 1 && dup.pages === 1 && dup.trust === "SOURCE",
    "two result URLs that differ only by fragment and host case are fetched and stored once", JSON.stringify(dup));

  arm();
  n.run("window.__search = " + JSON.stringify(searchOf(["https://example.com/a?x=1", "https://example.com/a?x=2"])) + ";");
  const query = await n.run("NcStudio.learn('copper wire').then(function (r) { return { ok: r.ok, puts: __puts.length, pages: __gets.filter(function (u) { return u.indexOf('example.com/a?') >= 0; }).length }; })");
  ok(query && query.ok === true && query.puts === 2 && query.pages === 2, "different query strings are both kept", JSON.stringify(query));

  arm();
  n.run("window.__mode = 'stop'; window.__search = " + JSON.stringify(searchOf(["https://example.com/stop"])) + ";");
  const stopped = await n.run("NcStudio.learn('copper wire').then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; return { ok: r.ok, why: r.why, status: t && t.status, puts: __puts.length, retry: t && t.retry }; })");
  ok(stopped && stopped.ok === false && stopped.status === "stopped" && stopped.puts === 0 && stopped.retry && stopped.retry.length === 1,
    "Stop during Learn does not store a source or mark the topic done", JSON.stringify(stopped));

  arm();
  n.run("window.__search = " + JSON.stringify(searchOf(["https://example.com/resume"])) + "; window.__mode = 'stop';");
  const resumed = await n.run("NcStudio.learn('copper wire').then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; window.__mode = 'ok'; return NcStudio.learn(t.topic, t).then(function (r2) { var t2 = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; return { first: r.ok, ok: r2.ok, status: t2 && t2.status, puts: __puts.length }; }); })");
  ok(resumed && resumed.first === false && resumed.ok === true && resumed.status === "done" && resumed.puts === 1,
    "an interrupted Learn resumes and only then stores the page", JSON.stringify(resumed));

  arm();
  n.run("window.__mode = 'cut'; window.__search = " + JSON.stringify(searchOf(["https://example.com/cut"])) + ";");
  const cut = await n.run("NcStudio.learn('copper wire').then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; return { ok: r.ok, status: t && t.status, puts: __puts.length, log: (t && NcStudio.state().log || []).join(' ') }; })");
  ok(cut && cut.ok === false && cut.status === "stopped" && cut.puts === 0 && /Incomplete download, not kept/.test(String(cut.log)),
    "a truncated download is not a Mind document", JSON.stringify(cut));

  arm();
  n.run("window.__mode = 'miss'; window.__search = " + JSON.stringify(searchOf(["https://example.com/gone"])) + ";");
  const miss = await n.run("NcStudio.learn('copper wire').then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; var n1 = __gets.length; window.__mode = 'ok'; return NcStudio.learn(t.topic, t).then(function (r2) { return { ok: r.ok, again: r2.ok, status: t.status, puts: __puts.length, extra: __gets.length - n1, missed: t.missed }; }); })");
  ok(miss && miss.ok === false && miss.puts === 0 && miss.extra === 1 && miss.missed && miss.missed.length === 1,
    "HTTP 404 is remembered and not fetched again, and it is not a success", JSON.stringify(miss));

  arm();
  const movedHtml = "<html><head><title>Copper</title></head><body><article><p>" + para.repeat(3) + "</p><p>" + para.repeat(3) + "</p><p>" + para.repeat(3) + "</p></article>"
    + "<a href=\"https://example.com/new\">next</a></body></html>";
  n.run("window.__html = " + JSON.stringify(movedHtml) + "; window.__final = 'https://example.com/new';");
  const moved = await n.run("NcStudio.scrape('https://example.com/old', 1).then(function (r) { return { ok: r.ok, pages: r.pages, puts: __puts.map(function (p) { return p.url; }), gets: __gets.filter(function (u) { return u.indexOf('robots') < 0; }) }; })");
  ok(moved && moved.ok === true && moved.pages === 1 && moved.puts.length === 1 && moved.puts[0] === "https://example.com/new"
    && moved.gets.indexOf("https://example.com/new") < 0 && moved.gets.indexOf("https://example.com/old") >= 0,
    "a redirect is stored once under the final URL and the target is not fetched again", JSON.stringify(moved));

  arm();
  const crawlHtml = "<html><head><title>Copper</title></head><body><article><p>" + para.repeat(3) + "</p><p>" + para.repeat(3) + "</p><p>" + para.repeat(3) + "</p></article>"
    + "<a href=\"https://example.com/crawl?x=1\">other</a><a href=\"https://example.com/crawl#z\">same</a></body></html>";
  n.run("window.__html = " + JSON.stringify(crawlHtml) + "; window.__final = '';");
  const crawl = await n.run("NcStudio.scrape('https://example.com/crawl', 1).then(function (r) { return { ok: r.ok, pages: r.pages, gets: __gets.filter(function (u) { return u.indexOf('robots') < 0; }) }; })");
  ok(crawl && crawl.ok === true && crawl.pages === 2 && crawl.gets.indexOf("https://example.com/crawl") >= 0 && crawl.gets.indexOf("https://example.com/crawl?x=1") >= 0
    && crawl.gets.every(function (u) { return u.indexOf("#") < 0; }) && crawl.gets.filter(function (u) { return u === "https://example.com/crawl"; }).length === 1,
    "scrape follows a query link, not a fragment of the same page", JSON.stringify(crawl));

  arm();
  const scrapeStop = await n.run("window.__mode = 'stop'; NcStudio.scrape('https://example.com/halt', 1).then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'scrape'; })[0]; return { ok: r.ok, status: t && t.status, puts: __puts.length, queued: t && t.queue && t.queue.length }; })");
  ok(scrapeStop && scrapeStop.ok === false && scrapeStop.status === "stopped" && scrapeStop.puts === 0 && scrapeStop.queued >= 1,
    "Stop during Scrape keeps the queue and does not publish the page", JSON.stringify(scrapeStop));

  arm();
  n.run("window.__mode = 'ok'; window.__final = ''; window.__search = " + JSON.stringify(searchOf(["https://example.com/shared"])) + ";");
  const shared = await n.run("NcStudio.learn('copper wire').then(function (r) { return NcStudio.scrape('https://example.com/shared', 0).then(function (r2) { return { learn: r.ok, scrape: r2.ok, puts: __puts.length, pages: r2.pages, again: __gets.filter(function (u) { return u === 'https://example.com/shared'; }).length }; }); })");
  ok(shared && shared.learn === true && shared.scrape === true && shared.puts === 1 && shared.pages === 0 && shared.again === 1,
    "a page Learn already stored is not fetched or stored again by Scrape", JSON.stringify(shared));

  arm();
  n.run("window.__search = " + JSON.stringify(searchOf(["https://example.com/full"])) + "; MeridianMind.putDoc = function () { return { ok: false, why: 'disk full' }; };");
  const refused = await n.run("NcStudio.learn('copper wire').then(function (r) { var t = NcStudio.state().topics.filter(function (x) { return x.kind === 'learn'; })[0]; return { ok: r.ok, status: t && t.status, retry: t && t.retry && t.retry.length }; })");
  ok(refused && refused.ok === false && refused.status === "stopped" && refused.retry === 1,
    "Mind refusing a page does not finish the topic", JSON.stringify(refused));

  const pdf = fs.readFileSync(path.join(__dirname, "../../../fetch/pdf/src/android/java/com/meridian/nullcloud/NcPdf.java"), "utf8");
  const loop = pdf.slice(pdf.indexOf("static Result extract"), pdf.indexOf("static String[] meta") > 0 ? pdf.length : pdf.length);
  ok(!/boolean cut = n > MAX_PAGES/.test(pdf), "a PDF longer than 120 pages is still read up to the cap");
  ok(/if \(n > MAX_PAGES\) cut = true;/.test(pdf) && /r\.truncated = cut;/.test(pdf), "passing the page cap sets truncated after the pages are read");
  ok(/if \(!r\.truncated && r\.text\.trim\(\)\.length\(\) < 20\) r\.error/.test(pdf), "a short complete PDF is the unreadable-text error, not a truncation");
  ok(/r\.truncated = true;/.test(pdf) && /Could not finish reading that PDF/.test(pdf), "an extraction that throws after some text keeps that text and marks it incomplete");

  /* bodyShort lives in fetch/download's plain-Java NcRangeDownload (one Content-Range reader; its JUnit test has every
     case); here the real class is compiled and asked the cases NullCloud's page and PDF reads depend on */
  const net = fs.readFileSync(path.join(__dirname, "../../../fetch/download/src/android/java/com/meridian/nullcloud/NcNet.java"), "utf8");
  ok((net.match(/NcRangeDownload\.bodyShort\(code, range,/g) || []).length === 2 && !/static boolean bodyShort\(/.test(net), "a 206 is judged from Content-Range, not from Content-Length alone: NcNet asks the one bodyShort");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "body-"));
  let ran;
  try {
    const rangeSrc = path.join(__dirname, "../../../fetch/download/src/main/java/com/meridian/nullcloud/NcRangeDownload.java");
    fs.writeFileSync(path.join(dir, "BodyShort.java"), "public class BodyShort {\n public static void main(String[] a) {\n"
      + " System.out.println(com.meridian.nullcloud.NcRangeDownload.bodyShort(200, null, 10, 10));\n"
      + " System.out.println(com.meridian.nullcloud.NcRangeDownload.bodyShort(200, null, 10, 9));\n"
      + " System.out.println(com.meridian.nullcloud.NcRangeDownload.bodyShort(200, null, -1, 4));\n"
      + " System.out.println(com.meridian.nullcloud.NcRangeDownload.bodyShort(206, null, 5, 5));\n"
      + " System.out.println(com.meridian.nullcloud.NcRangeDownload.bodyShort(206, \"bytes 0-9/10\", 10, 10));\n"
      + " System.out.println(com.meridian.nullcloud.NcRangeDownload.bodyShort(206, \"bytes 0-4/10\", 5, 5));\n"
      + "} }\n");
    const jav = cp.spawnSync("javac", ["-encoding", "UTF-8", "-nowarn", "-d", dir, "-sourcepath", [path.join(__dirname, "../../../fetch/download/src/main/java"), path.join(__dirname, "../../../phone/net-switch/src/main/java")].join(path.delimiter), rangeSrc, path.join(dir, "BodyShort.java")], { cwd: dir, encoding: "utf8" });
    ran = jav.status === 0 ? cp.spawnSync("java", ["-cp", dir, "BodyShort"], { encoding: "utf8" }) : { status: 1, stdout: "", stderr: jav.stderr };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
  ok(ran.status === 0 && ran.stdout.trim() === "false\ntrue\nfalse\ntrue\nfalse\ntrue",
    "a body is short only when bytes are missing or a 206 is not the whole resource", JSON.stringify({ code: ran.status, out: ran.stdout, err: ran.stderr }));

  const bridge = fs.readFileSync(path.join(__dirname, "../src/android/java/com/meridian/nullcloud/NcBridge.java"), "utf8");
  ok(/o\.put\("truncated", r\.truncated \|\| p\.truncated\)/.test(bridge) && /o\.put\("truncated", p\.truncated\)/.test(bridge) && /o\.put\("truncated", r\.truncated\)/.test(bridge),
    "the bridge passes the truncated flag for a fetched PDF, a fetched page and a picked PDF");
  const ask = fs.readFileSync(path.join(__dirname, "../src/android/java/com/meridian/nullcloud/FamilyAsk.java"), "utf8");
  ok(/pdfText\(r, false\)/.test(ask) && /pdfText\(r, p\.truncated\)/.test(ask) && /This download is incomplete/.test(ask),
    "Family Ask prefixes a cut PDF and a cut page instead of returning them as complete");

  n.run("window.MeridianStudio = null; state.pdf = null; state.src = '';");
  const shown = await n.run("(async function () {\n"
    + "ncPdfText(JSON.stringify({ name: 'big.pdf', text: 'Hello from the pages that were read.', pages: 130, truncated: true }));\n"
    + "var row = readView();\n"
    + "var cut = await getSource();\n"
    + "ncPdfText(JSON.stringify({ name: 'small.pdf', text: 'Hello from a short complete document.', pages: 2, truncated: false }));\n"
    + "var whole = await getSource();\n"
    + "ncPdfText(JSON.stringify({ error: 'This PDF has no readable text (it may be scanned images).', text: '' }));\n"
    + "var scan = state.pdf && state.pdf.name;\n"
    + "window.fetchPage = function () { return Promise.resolve({ status: 200, kind: 'pdf', text: 'Hello from a downloaded PDF that was cut.', url: 'https://example.com/a.pdf', pages: 200, truncated: true }); };\n"
    + "state.pdf = null; state.src = 'https://example.com/a.pdf';\n"
    + "var url = await getSource();\n"
    + "return { cut: cut.incomplete && cut.text.indexOf('This PDF is incomplete') === 0 && cut.text.indexOf('Hello from the pages') > 0, pages: cut.pages,\n"
    + " whole: whole.incomplete === false && whole.text.indexOf('This PDF is incomplete') < 0, row: row.indexOf('incomplete') >= 0,\n"
    + " scan: scan, url: url.incomplete === true && url.text.indexOf('This PDF is incomplete') === 0 };\n"
    + "})()");
  ok(shown && shown.cut === true && shown.pages === 130 && shown.whole === true && shown.row === true && shown.scan === "small.pdf" && shown.url === true,
    "a cut PDF stays incomplete in the reader and in the text the model sees; a short complete PDF does not", JSON.stringify(shown));

  console.log(fails ? fails + " failed" : "all passed");
  process.exit(fails ? 1 : 0);
})().catch(function (e) { console.log("FAIL " + (e && e.stack || e)); process.exit(1); });
