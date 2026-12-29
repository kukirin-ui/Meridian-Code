/* MERIDIAN_READER  meridian-reader.js: a web page in, what is written on it out. The one reader for every app (until 29 December 2026
   there were five, and Chat's kept the menus and cut a page at 4,000 characters).

   MeridianReader.read(html, url) -> { title, text, quality, rule }
     text     headings as #, lists as -, tables row by row with |, code in ```; menus, banners, forms and adverts left out
     quality  0 to 1, measured: enough words, prose in paragraphs, little of it links
     rule     where the text was found, for the log
   The page's own order is kept and nothing in the text is left out because it was said before. Tried on 53 awkward pages in twelve languages
   (test/readertest.js keeps the kinds). Needs a DOM (every app's page has one); nothing of the page runs. */
(function (W) {
  "use strict";
  var DROP = "script,style,noscript,template,svg,canvas,iframe,object,embed,nav,button,select,input,textarea,dialog,[hidden],[aria-hidden=true],[role=navigation],[role=banner],[role=search],[role=dialog],[role=alertdialog],[role=contentinfo],[role=menu],[role=menubar],[role=toolbar],rt,rp";
  /* what a page calls its furniture; matched as whole words of class and id, never inside the text's own container */
  var FURNITURE = /(^|[\s_-])(cookies?|consent|gdpr|newsletter|subscribe|advert(isement)?s?|ads?|sponsor(ed)?|promo|social|share|sharing|breadcrumbs?|pagination|skip-?link|sidebar|navbox|navbar|catlinks|editsection|jump-?to-?nav|printfooter|sitenotice|authority-control|toc|back-to-top|feedback|popup|modal|related-(posts|articles|content)|recommended|interlanguage(-link)?|mw-portlet-lang|lang(uage)?-(list|switch(er)?|selector))([\s_-]|$)/i;
  var BLOCK = { P: 1, DIV: 1, SECTION: 1, ARTICLE: 1, MAIN: 1, UL: 1, OL: 1, LI: 1, DL: 1, DT: 1, DD: 1, BLOCKQUOTE: 1, PRE: 1, TABLE: 1, TR: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, FIGURE: 1, FIGCAPTION: 1, HEADER: 1, FOOTER: 1, ASIDE: 1, FORM: 1, FIELDSET: 1, DETAILS: 1, SUMMARY: 1, ADDRESS: 1, HR: 1, CENTER: 1, BODY: 1, THEAD: 1, TBODY: 1, TFOOT: 1, CAPTION: 1 };
  function words(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
  function size(t) { return words(t).length; }
  /* text that is not a link: menus are links from end to end */
  function own(node) { var n = size(node.textContent), l = 0; node.querySelectorAll("a").forEach(function (a) { l += size(a.textContent); }); return Math.max(0, n - l); }
  function tidy(doc) {
    var body = doc.body || doc.documentElement;
    doc.querySelectorAll(DROP).forEach(function (n) { n.remove(); });
    var all = size(body.textContent);
    /* furniture goes unless it holds most of the page: some sites call their whole page "sidebar-layout" */
    body.querySelectorAll("[class],[id]").forEach(function (n) {
      if (!n.isConnected || /^(H[1-6]|BODY|MAIN|ARTICLE|P|PRE|CODE|TD|TH)$/.test(n.tagName)) return;
      var name = (n.getAttribute("class") || "") + " " + (n.id || "");
      if (name.length < 400 && FURNITURE.test(name) && size(n.textContent) < all * 0.3) n.remove();
    });
    body.querySelectorAll("header,footer,aside").forEach(function (n) {
      if (!n.isConnected || n.closest("article,blockquote,li")) return;
      if (n.tagName === "HEADER" && n.querySelector("h1")) return;      /* the title stands in it */
      if (size(n.textContent) < all * 0.3) n.remove();
    });
    return body;
  }
  /* the smallest part that still holds nearly all of the page's own words: step down while one child has them */
  function find(body, name) {
    var at = body, rule = "body", said = body.querySelectorAll("article").length === 1 ? body.querySelector("article") : body.querySelector("main,[role=main],[itemprop=articleBody]");
    var all = own(body);
    if (said && own(said) > all * 0.5) { at = said; rule = said.tagName.toLowerCase(); }
    for (var i = 0; i < 40; i++) {
      var have = own(at), next = null;
      for (var c = at.firstElementChild; c; c = c.nextElementSibling) if (BLOCK[c.tagName] && !/^(P|LI|TR|TABLE|PRE|UL|OL|DL|TBODY|H[1-6])$/.test(c.tagName) && own(c) >= have * 0.93) { next = c; break; }
      /* an introduction or the title beside it is part of the text: inside the page's own <main> nothing of it is left behind */
      if (next && rule === "body" && [].some.call(body.querySelectorAll("h1"), function (h) { return at.contains(h) && !next.contains(h) && size(h.textContent) > 1 && name.indexOf(words(h.textContent)) >= 0; })) break;   /* the page's own title stands beside its text */
      if (!next || have - own(next) > (rule === "body" ? have * 0.07 : 25)) break;
      at = next; if (rule === "body") rule = "densest";
    }
    return { node: at, rule: rule };
  }
  function line(node, out) {      /* the words of one line, links and emphasis without their marks */
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) out.push(c.nodeValue.replace(/\s+/g, " "));
      else if (c.nodeType === 1) { if (c.tagName === "BR") out.push("\n"); else if (c.tagName === "CODE" || c.tagName === "KBD") { out.push("`" + c.textContent + "`"); } else { if (BLOCK[c.tagName]) out.push(" "); line(c, out); if (BLOCK[c.tagName]) out.push(" "); } }
    }
    return out;
  }
  function said(node) { return line(node, []).join("").replace(/``/g, "").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").trim(); }
  function hasBlock(node) { for (var c = node.firstElementChild; c; c = c.nextElementSibling) { if (BLOCK[c.tagName] || hasBlock(c)) return true; } return false; }
  function walk(node, out, deep) {
    var loose = [];
    var flush = function () { if (!loose.length) return; var t = loose.join("").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").trim(); loose = []; if (t) out.push(t); };
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { loose.push(c.nodeValue.replace(/\s+/g, " ")); continue; }
      if (c.nodeType !== 1) continue;
      var T = c.tagName, t;
      if (T === "BR") { loose.push("\n"); continue; }
      if (!BLOCK[T] && !hasBlock(c)) { if (T === "CODE" || T === "KBD") loose.push("`" + c.textContent + "`"); else loose.push(said(c).replace(/^(?=\S)/, /^\s/.test(c.textContent) ? " " : "") + (/\s$/.test(c.textContent) ? " " : "")); continue; }
      flush();
      if (/^H[1-6]$/.test(T)) { t = words(c.textContent); if (t) out.push("#".repeat(Math.min(5, +T[1] + 1)) + " " + t); }
      else if (T === "PRE") { t = c.textContent.replace(/\s+$/, ""); if (t.trim()) out.push("```\n" + t + "\n```"); }
      else if (T === "UL" || T === "OL") items(c, out, deep);
      else if (T === "TABLE") table(c, out);
      else if (T === "DT" || T === "SUMMARY") { t = said(c); if (t) out.push(t); }
      else if (T === "HR") { /* a line is no text */ }
      else if (hasBlock(c)) walk(c, out, deep);
      else { t = said(c); if (t) out.push(T === "BLOCKQUOTE" ? "> " + t.replace(/\n/g, "\n> ") : t); }
    }
    flush();
  }
  function items(list, out, deep) {
    var n = parseInt(list.getAttribute("start"), 10) || 1, pad = "  ".repeat(Math.min(deep, 4)), ol = list.tagName === "OL";
    for (var li = list.firstElementChild; li; li = li.nextElementSibling) {
      if (li.tagName === "UL" || li.tagName === "OL") { items(li, out, deep + 1); continue; }
      var mark = pad + (ol ? n++ + ". " : "- ");
      if (!hasBlock(li)) { var t = said(li); if (t) out.push(mark + t.replace(/\n+/g, " ")); continue; }
      var inner = []; walk(li, inner, deep + 1); if (inner.length) { inner[0] = mark + inner[0].trim(); Array.prototype.push.apply(out, inner); }
    }
  }
  function table(tab, out) {
    var rows = Array.prototype.filter.call(tab.querySelectorAll("tr"), function (r) { return r.closest("table") === tab; }), data = rows.filter(function (r) { return r.children.length > 1; }).length;
    var nested = tab.querySelector("table,h1,h2,h3,p + p,pre");
    if (nested && data < 3 || data < 1) { rows.forEach(function (r) { for (var c = r.firstElementChild; c; c = c.nextElementSibling) walk(c, out, 0); }); return; }   /* a table only for the layout */
    var cap = tab.querySelector("caption"); if (cap && cap.closest("table") === tab) { var ct = words(cap.textContent); if (ct) out.push(ct); }
    var text = []; rows.forEach(function (r) { var cells = []; for (var c = r.firstElementChild; c; c = c.nextElementSibling) cells.push(words(said(c).replace(/\n/g, " ")).replace(/\|/g, "/")); if (cells.join("")) text.push(cells.join(" | ")); });
    if (text.length) out.push(text.join("\n"));
  }
  /* what many pages say about themselves for machines: a recipe or a guide is read from it exactly */
  function told(doc) {
    var out = [], strip = function (s) { return words(String(s).replace(/<[^>]+>/g, " ")); }, time = function (s) { var m = /PT(?:(\d+)H)?(?:(\d+)M)?/.exec(String(s)); return m ? ((m[1] ? m[1] + " h " : "") + (m[2] ? m[2] + " min" : "")).trim() || String(s) : String(s); };
    var one = function (n) {
      if (!n || typeof n !== "object") return; if (Array.isArray(n)) { n.forEach(one); return; } if (n["@graph"]) one(n["@graph"]);
      var type = [].concat(n["@type"] || []).join(","), steps = [];
      var walkSteps = function (x) { if (!x) return; if (typeof x === "string") steps.push(x); else if (Array.isArray(x)) x.forEach(walkSteps); else if (x.itemListElement) walkSteps(x.itemListElement); else if (x.text || x.name) steps.push(x.text || x.name); };
      if (/Recipe/i.test(type)) {
        out.push("RECIPE DATA (from the page):", "Name: " + strip(n.name || "")); if (n.recipeYield) out.push("Servings: " + [].concat(n.recipeYield).map(strip).join(", "));
        ["prepTime", "cookTime", "totalTime"].forEach(function (k) { if (n[k]) out.push(k + ": " + time(n[k])); });
        if (n.recipeIngredient) { out.push("Ingredients:"); [].concat(n.recipeIngredient).forEach(function (i) { out.push("- " + strip(i)); }); }
        walkSteps(n.recipeInstructions); if (steps.length) { out.push("Steps:"); steps.forEach(function (s, i) { out.push(i + 1 + ". " + strip(s)); }); }
      } else if (/HowTo/i.test(type) && n.step) { walkSteps(n.step); out.push("HOW-TO DATA (from the page): " + strip(n.name || "")); steps.forEach(function (s, i) { out.push(i + 1 + ". " + strip(s)); }); }
    };
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(function (s) { try { one(JSON.parse(s.textContent)); } catch (e) { /* not JSON: the page's own words are still read */ } });
    return out.join("\n");
  }
  function quality(node, text) {
    var n = (text.match(/\S+/g) || []).length; if (!n) return 0;
    var all = size(node.textContent) || 1, prose = text.split("\n").filter(function (l) { return l.length > 80; }).length;
    return Math.round(Math.min(1, n / 350) * (own(node) / all) * (prose >= 3 ? 1 : prose ? 0.7 : 0.4) * 100) / 100;
  }
  function read(html, url) {
    var doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    var meta = function (s) { var m = doc.querySelector(s); return m ? words(m.getAttribute("content")) : ""; };
    var title = meta('meta[property="og:title"]') || words(doc.title) || String(url || ""), data = told(doc);
    var body = tidy(doc); if (!body) return { title: title, text: "", quality: 0, rule: "" };
    var got = find(body, words(doc.title)), out = []; walk(got.node, out, 0);
    var text = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { title: title, text: (data ? data + "\n\n" : "") + text, quality: quality(got.node, text), rule: got.rule };
  }
  W.MeridianReader = { read: read };
  if (W.MeridianPage && MeridianPage.provide) MeridianPage.provide("page.read", read);
})(window);
