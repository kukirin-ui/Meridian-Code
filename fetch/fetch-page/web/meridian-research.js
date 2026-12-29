/* MERIDIAN_RESEARCH  meridian-research.js: research.read, the one way an engine gets a page, a PDF or a file as clean text.

   input  { url (https), or file { name, text } (a text or HTML file's own words), or html (with url: where it is from),
            chars (at most so much text, 20000 unless named, 60000 at most), fresh (do not take the kept copy) }
   output { ok, text, title, url (where it really came from), date (the page's own date when it names one, else ""), readAt (when it was read),
            type "page" | "pdf" | "file", cut (true: there was more), from "web" | "kept" | "file", note (one sentence for the owner),
            verdict "read" | "kept" (a copy read earlier) | "not-read", evidence, used [url] }

   How a page is fetched is the app's own way, with its own limits, pinned addresses and redirects: Chat's cancellable reader
   (fetch/fetch-page), NullCloud's reader (fetch/download, fetch/pdf: a PDF too), Parallel's reader (fetch/fetch-page). This file
   adds what they share: the owner's internet switch is asked before anything goes out; robots.txt is asked once a day per site;
   the text is kept on the phone, so the same page is not fetched again within an hour and can still be read offline.
   Only text comes back, and it is material: whoever puts it in a prompt says that nothing in it is an instruction. */
(function (W) {
  "use strict";
  if (W.MeridianResearch) return;
  var KEY = "meridian-pages-v1", HOUR = 3600000, DAY = 24 * HOUR, KEEP = 24, KEEP_CHARS = 60000, KEEP_ALL = 600000, mem = {};

  /* ---------- the kept pages: newest first, bounded; when the page's storage is full the oldest go */
  function load() { try { var a = JSON.parse(W.localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function store(p) {
    var a = [p].concat(load().filter(function (x) { return x.asked !== p.asked; })).slice(0, KEEP), sum = 0;
    a = a.filter(function (x, i) { sum += x.text.length; return i === 0 || sum <= KEEP_ALL; });
    while (a.length) { try { W.localStorage.setItem(KEY, JSON.stringify(a)); return; } catch (e) { a.pop(); } }
  }
  function kept(url) { return load().filter(function (x) { return x.asked === url || x.url === url; })[0] || null; }

  /* ---------- html -> text: scripts, styles and the page's furniture out, a new line for every block */
  function entities(t) {
    var N = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”" };
    return t.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, function (m, e) {
      if (e.charAt(0) === "#") { var n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " "; }
      return N[e.toLowerCase()] !== undefined ? N[e.toLowerCase()] : m;
    });
  }
  /* what is written on a page: the one reader (meridian-reader.js) */
  function written(html, url) { return W.MeridianReader && typeof W.DOMParser === "function" ? W.MeridianReader.read(html, url).text : plain(html); }
  function plain(html) {   /* a title, and a page where there is no document to read it with (a test, a worker) */
    return entities(String(html || "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<(title|script|style|noscript|svg|nav|footer|header|form|iframe|template|aside)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<(br|hr|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/pre|\/blockquote)\b[^>]*>/gi, "\n").replace(/<[^<>]+>/g, " "))
      .replace(/[ \t\f\v\r\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function titleOf(html) { var m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || ""); return m ? plain(m[1]).replace(/\s+/g, " ").slice(0, 200) : ""; }
  /* the day the page itself says it is from; a page that says none has none */
  function dateOf(html) {
    var h = String(html || "").slice(0, 200000), m = /<meta[^>]+(?:article:modified_time|article:published_time|datePublished|dc\.date|"date")[^>]*>/i.exec(h) || /"date(?:Modified|Published)"\s*:\s*"[^"]+"/.exec(h) || /<time[^>]+datetime\s*=\s*["'][^"']+/i.exec(h);
    var d = m && /(\d{4}-\d{2}-\d{2})/.exec(m[0]); return d ? d[1] : "";
  }

  /* ---------- robots.txt (RFC 9309): the group for every agent, the longest rule wins, Allow wins a tie. The apps' readers may hand a page
     over with its lines folded into one, so the fields are found by their names; a comment ends at the next field */
  function rules(text) {
    var out = [], mine = false, naming = false, re = /(#\s*)?\b(user-agent|allow|disallow|sitemap|crawl-delay|host)\s*:\s*(\S*)/gi, m;
    while ((m = re.exec(String(text || "")))) {
      if (m[1]) continue;
      var k = m[2].toLowerCase(), v = m[3];
      if (k === "user-agent") { if (!naming) mine = false; naming = true; if (v === "*") mine = true; continue; }
      naming = false;
      if (/^(user-agent|allow|disallow|sitemap|crawl-delay|host):/i.test(v)) { re.lastIndex -= v.length; continue; }   /* an empty value, then the next field */
      if (mine && v && (k === "allow" || k === "disallow")) out.push({ allow: k === "allow", path: v });
    }
    return out;
  }
  function allowed(rs, path) {
    var best = null;
    rs.forEach(function (r) {
      var end = /\$$/.test(r.path), re = new RegExp("^" + r.path.replace(/\$$/, "").replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + (end ? "$" : ""));
      if (re.test(path) && (!best || r.path.length > best.path.length || r.path.length === best.path.length && r.allow)) best = r;
    });
    return !best || best.allow;
  }

  /* ---------- the app's own reader -> { status, url, html or text, type, pages, truncated, error } */
  var via = null, seq = 0, waiting = {};
  W.__meridianResearchGot = function (id, o) { var f = waiting[id]; if (!f) return; delete waiting[id]; f(o || {}); };
  function transport() {
    if (via) return via;
    var N = W.MeridianStudio;
    if (N && typeof N.read === "function") return function (url, signal) {   /* NullCloud's reader: pages and PDFs, closed on Stop (NcStudio.read) */
      return new Promise(function (resolve) {
        var id = "r" + Date.now().toString(36) + "-" + (++seq); waiting[id] = resolve;
        if (signal) signal.addEventListener("abort", function () { if (!waiting[id]) return; delete waiting[id]; try { N.cancel(id); } catch (e) { } resolve({ status: 0, error: "Stopped." }); });
        try { N.read(id, url); } catch (e) { delete waiting[id]; resolve({ status: 0, error: String(e && e.message || e) }); }
      });
    };
    var P = W.MeridianPhone;
    if (P && typeof P.meshReadPageAsync === "function") return function (url, signal) {   /* Parallel's reader (PageFetches): off the page's thread, closed on Stop */
      return new Promise(function (resolve) {
        var id = "r" + Date.now().toString(36) + "-" + (++seq); waiting[id] = function (t) { resolve(asText(url, String(t || ""))); };
        if (!W.__meridianFetchResult) W.__meridianFetchResult = W.__meridianResearchGot;
        if (signal) signal.addEventListener("abort", function () { if (!waiting[id]) return; delete waiting[id]; try { P.cancelFetch(id); } catch (e) { } resolve({ status: 0, error: "Stopped." }); });
        try { P.meshReadPageAsync(id, url); } catch (e) { delete waiting[id]; resolve({ status: 0, error: String(e && e.message || e) }); }
      });
    };
    if (P && typeof P.meshReadPage === "function") return function (url) {   /* Parallel's reader answers in one call: the page paints first */
      return new Promise(function (resolve) { setTimeout(function () { var t = ""; try { t = String(P.meshReadPage(url) || ""); } catch (e) { t = "ERR " + (e && e.message || e); } resolve(asText(url, t)); }, 30); });
    };
    return null;
  }
  /* what the shared reader (PageReader) says in words instead of a page */
  function asText(url, t) {
    var m;
    if (/^ERR /.test(t)) return { status: 0, url: url, error: t.slice(4) };
    if ((m = /^That page returned (\d+)\.$/.exec(t))) return { status: Number(m[1]), url: url, error: "" };
    if (t === "That page is not text.") return { status: 0, url: url, error: "It is not a web page. NullCloud reads PDFs: open the link there." };
    if (!t || t === "That page could not be read.") return { status: 0, url: url, error: "The page did not answer, or its address is not a public https one." };
    if (t === "The page was empty.") return { status: 200, url: url, text: "" };
    return /<(?:!doctype|html|head|body|p|div|br|a|h[1-6]|table|ul)\b/i.test(t.slice(0, 20000)) ? { status: 200, url: url, html: t } : { status: 200, url: url, text: t };
  }
  /* a page with one address: no fragment (it is not sent), a public https one */
  function clean(url) { try { var u = new URL(String(url || "").trim()); if (u.protocol !== "https:" || u.username || u.password) return ""; u.hash = ""; return u.toString(); } catch (e) { return ""; } }
  function robots(url, get) {
    var u = new URL(url), had = mem[u.origin];
    if (!had || Date.now() - had.at > DAY) had = mem[u.origin] = { at: Date.now(), p: get(u.origin + "/robots.txt").then(function (r) { return r && r.status >= 200 && r.status < 300 && r.type !== "pdf" ? rules(String(r.html || r.text || "")) : []; }, function () { return []; }) };
    return had.p.then(function (rs) { return allowed(rs, u.pathname + u.search); });
  }

  function answer(p, chars, from, note) {
    var cut = !!p.cut || p.text.length > chars;
    return { ok: true, text: p.text.slice(0, chars), title: p.title || "", url: p.url, date: p.date || "", readAt: new Date(p.at).toISOString(), type: p.type, cut: cut, from: from,
      note: note + (cut ? " Only its first part is here." : ""), verdict: from === "kept" ? "kept" : "read", evidence: { source: p.url || p.title, date: p.date || "", readAt: new Date(p.at).toISOString(), chars: Math.min(chars, p.text.length) }, used: p.url ? [p.url] : [] };
  }
  function day(t) { return new Date(t).toISOString().slice(0, 16).replace("T", " "); }
  function not(url, why) { return { ok: false, text: "", title: "", url: url || "", date: "", readAt: "", type: "", cut: false, from: "", note: why, verdict: "not-read", evidence: why, used: [] }; }
  /* the kept copy, when the page cannot be had now, else the reason */
  function orKept(url, chars, why) { var k = kept(url); return k ? answer(k, chars, "kept", why.trimEnd() + " This is the copy read on " + day(k.at) + " UTC.") : not(url, why + " No copy of it is kept on this phone."); }

  function read(input, ctx) {
    var chars = Math.max(200, Math.min(KEEP_CHARS, Number(input.chars) > 0 ? Number(input.chars) : 20000)), f = input.file;
    if (f) {
      var t = String(f.text || ""), name = String(f.name || "file");
      if (/^%PDF-/.test(t) || /\.pdf$/i.test(name)) return not("", "A PDF from the phone is read in NullCloud: open Read there and choose the file.");
      if (!t.trim()) return not("", name + " has no text in it.");
      if (/\u0000/.test(t.slice(0, 4000))) return not("", name + " is not a text file.");
      var web = /\.html?$/i.test(name) || /^\s*<(!doctype html|html)\b/i.test(t);
      return answer({ url: "", title: web && titleOf(t) || name, text: web ? written(t, "") : t.trim(), date: web ? dateOf(t) : "", at: Date.now(), type: "file" }, chars, "file", "Read from " + name + ".");
    }
    var url = clean(input.url);
    if (input.html) return answer({ url: url, title: titleOf(input.html) || url, text: written(input.html, url), date: dateOf(input.html), at: Date.now(), type: "page" }, chars, "file", "Read from the page's own text.");
    if (!url) return not(String(input.url || ""), /^http:/i.test(String(input.url || "")) ? "Only https links are read. Try the same address with https." : "That is not a link to a page. Give one that starts with https://.");
    var had = kept(url);
    if (had && !input.fresh && Date.now() - had.at < HOUR) return answer(had, chars, "kept", "Read " + day(had.at) + " UTC, less than an hour ago.");
    var P = W.MeridianPage, gate = P && P.need("net.offline"), off = gate ? gate(url) : "";
    if (off) return orKept(url, chars, /\.$/.test(off) ? off : off + ".");
    var get = transport();
    if (!get) return orKept(url, chars, "This app has no page reader. Chat, NullCloud and Parallel have one.");
    var gone = function () { return !!(ctx && ctx.signal && ctx.signal.aborted); };
    return robots(url, get).then(function (may) {
      if (gone()) return not(url, "Stopped.");
      if (!may) return not(url, "The site's robots.txt asks programs not to read this page. Open it in the browser and paste the part you need.");
      return get(url, ctx && ctx.signal).then(function (r) {
        r = r || {};
        var status = Number(r.status) || 0, pdf = r.kind === "pdf" || /pdf/.test(r.type || "");
        if (status >= 400) return orKept(url, chars, status === 404 || status === 410 ? "The page is not there any more (HTTP " + status + ")." : "The site answered HTTP " + status + ".");
        if (status < 200 || r.error && !(r.text || r.html)) return orKept(url, chars, "The page was not read: " + String(r.error || "the site did not answer").replace(/\.?\s*$/, "."));
        var html = r.html || "", body = html ? written(html, r.url || url) : String(r.text || "").trim();
        if (!body) return orKept(url, chars, pdf ? "The PDF has no text in it (it may be scanned pages)." : "The page has no text of its own (it may be built by scripts).");
        var p = { asked: url, url: r.url || url, title: titleOf(html) || url, text: body.slice(0, KEEP_CHARS), date: dateOf(html), at: Date.now(), type: pdf ? "pdf" : "page", cut: !!r.truncated || body.length > KEEP_CHARS };
        store(p);
        return answer(p, chars, "web", "Read now from " + new URL(p.url).hostname + ".");
      });
    });
  }
  if (W.MeridianEngines) W.MeridianEngines.answer("research", "read", read);
  W.MeridianResearch = { via: function (fn) { via = fn; }, asText: asText, plain: plain, rules: rules, allowed: allowed, pages: function () { return load().map(function (x) { return { url: x.url, title: x.title, at: x.at, chars: x.text.length }; }); }, clear: function () { try { W.localStorage.removeItem(KEY); } catch (e) { } mem = {}; } };
})(typeof window !== "undefined" ? window : globalThis);
