/* A small HTML document for tests in plain node: tags, attributes, text, entities, and the selectors the apps' pages use
   (tag, .class, #id, [attr], [attr=value], a + b, and lists of them). Not a browser: no styles, no scripts, no error repair beyond the
   tags that HTML lets stand open. parse(html) -> document */
"use strict";
const VOID = /^(AREA|BASE|BR|COL|EMBED|HR|IMG|INPUT|LINK|META|SOURCE|TRACK|WBR)$/, RAW = /^(SCRIPT|STYLE|TEXTAREA|TITLE)$/;
const SHUTS = { P: /^(P|DIV|UL|OL|DL|TABLE|H[1-6]|PRE|SECTION|ARTICLE|BLOCKQUOTE|HR|FORM|HEADER|FOOTER|ASIDE|NAV|MAIN)$/, LI: /^LI$/, TR: /^TR$/, TD: /^(TD|TH|TR)$/, TH: /^(TD|TH|TR)$/, DT: /^(DT|DD)$/, DD: /^(DT|DD)$/, OPTION: /^OPTION$/ };
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ndash: "–", mdash: "—", hellip: "…", rsquo: "’" };
const said = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : e in NAMED ? NAMED[e] : m);
class Node { constructor(type) { this.nodeType = type; this.parentNode = null; this.childNodes = []; }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const p = this.parentNode; return p && p.childNodes[p.childNodes.indexOf(this) + 1] || null; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((n) => n.textContent).join(""); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.nodeType === 9; }
  add(n) { n.parentNode = this; this.childNodes.push(n); return n; }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  contains(n) { while (n && n !== this) n = n.parentNode; return !!n; }
  querySelectorAll(sel) { const is = matcher(sel), out = []; (function walk(n) { n.childNodes.forEach((c) => { if (c.nodeType === 1) { if (is(c)) out.push(c); walk(c); } }); })(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
class Element extends Node { constructor(tag, attrs) { super(1); this.tagName = tag; this.attrs = attrs; }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  get id() { return this.attrs.id || ""; }
  get className() { return this.attrs.class || ""; }
  get href() { return this.attrs.href || ""; }
  matches(sel) { return matcher(sel)(this); }
  closest(sel) { const is = matcher(sel); let n = this; while (n && n.nodeType === 1) { if (is(n)) return n; n = n.parentNode; } return null; }
}
function matcher(sel) {
  const any = String(sel).split(",").map((s) => { s = s.trim(); const pair = /^([^\s[]+)\s*\+\s*([^\s[]+)$/.exec(s);
    if (pair) { const one = matcher(pair[1]), two = matcher(pair[2]); return (n) => { if (!two(n) || !n.parentNode) return false; const all = n.parentNode.children, i = all.indexOf(n); return i > 0 && one(all[i - 1]); }; }
    if (!/^(\*|[\w-]+)?([.#][\w-]+|\[[^\]]+\])*$/.test(s)) throw new Error("minidom: a selector it does not know: " + s);
    const tag = (/^[\w-]+/.exec(s) || [""])[0].toUpperCase(), rest = s.match(/[.#][\w-]+|\[[^\]]+\]/g) || [];
    return (n) => (!tag || n.tagName === tag) && rest.every((r) => { if (r[0] === ".") return (" " + n.className + " ").includes(" " + r.slice(1) + " "); if (r[0] === "#") return n.id === r.slice(1);
      const m = /^\[([\w:-]+)(?:=["']?(.*?)["']?)?\]$/.exec(r); return m[2] === undefined ? n.getAttribute(m[1]) !== null : n.getAttribute(m[1]) === m[2]; }); });
  return (n) => any.some((f) => f(n));
}
function parse(html) {
  const doc = new Node(9), root = doc.add(new Element("HTML", {})), head = root.add(new Element("HEAD", {})), body = root.add(new Element("BODY", {}));
  let at = body, i = 0; const h = String(html || "");
  const text = (t) => { if (t && !(at === root && !t.trim())) { const n = new Node(3); n.nodeValue = said(t); at.add(n); } };
  while (i < h.length) {
    const b = h.indexOf("<", i); if (b < 0) { text(h.slice(i)); break; } if (b > i) text(h.slice(i, b));
    if (h.startsWith("<!--", b)) { const e = h.indexOf("-->", b); i = e < 0 ? h.length : e + 3; continue; }
    if (h[b + 1] === "!" || h[b + 1] === "?") { const e = h.indexOf(">", b); i = e < 0 ? h.length : e + 1; continue; }
    const m = /^<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/i.exec(h.slice(b, b + 20000)); if (!m) { text("<"); i = b + 1; continue; }
    i = b + m[0].length; const T = m[2].toUpperCase();
    if (m[1]) { if (T === "HEAD") { at = body; continue; } if (T === "BODY" || T === "HTML") continue; let n = at; while (n !== body && n !== head && n !== root && n.tagName !== T) n = n.parentNode; if (n.tagName === T && n !== body && n !== head) at = n.parentNode; continue; }
    const attrs = {}; m[3].replace(/([^\s=\/"'<>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g, (x, k, v) => { attrs[k.toLowerCase()] = v === undefined ? "" : said(v.replace(/^["']|["']$/g, "")); return ""; });
    if (T === "HTML") continue; if (T === "HEAD") { at = head; continue; } if (T === "BODY") { Object.assign(body.attrs, attrs); at = body; continue; }
    if (SHUTS[at.tagName] && SHUTS[at.tagName].test(T)) at = at.parentNode; if (at.tagName === "TR" && T === "TR") at = at.parentNode;
    const n = (at === body && !body.childNodes.length && /^(TITLE|META|LINK|BASE)$/.test(T) ? head : at).add(new Element(T, attrs));
    if (VOID.test(T) || /\/\s*$/.test(m[3]) && /^(PATH|CIRCLE|RECT|LINE|USE)$/.test(T)) continue;
    if (RAW.test(T)) { const e = h.toLowerCase().indexOf("</" + m[2].toLowerCase(), i), end = e < 0 ? h.length : e, t = new Node(3); t.nodeValue = T === "SCRIPT" || T === "STYLE" ? h.slice(i, end) : said(h.slice(i, end)); n.add(t); i = e < 0 ? h.length : h.indexOf(">", e) + 1; continue; }
    at = n;
  }
  doc.body = body; doc.head = head; doc.documentElement = root; const t = root.querySelector("title"); doc.title = t ? t.textContent.replace(/\s+/g, " ").trim() : ""; return doc;
}
function DOMParser() { } DOMParser.prototype.parseFromString = parse;
module.exports = { parse, DOMParser };
