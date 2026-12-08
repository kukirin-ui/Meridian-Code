/* Moved unchanged from the old Chat page (apps/chat/web/chat.js) by tools/split_chatjs.js; do not edit here before
   the whole page is moved: edit the map (tools/chatjs_map.json) and run the tool. This station's functions, in their old order. */

function webMayLeave(local, text) { return !local || X.web === "on" || !!X.online || webOnce || WEB_ASKED.test(String(text || "")); }
function webWanted(text) { if (webOnce || X.web === "on") return true; if (X.web === "off") return false; return WEB_RX.test(String(text || "")); }
function smallTalk(text) {
  const t = String(text || "").trim(); if (t.length < 8 || GREET_RX.test(t)) return true;
  const rest = t.replace(OPEN_RX, "").trim();
  return rest.length < 4 || (CHAT_RX.test(rest) && rest.length < 40);
}
function webAsk(text) {
  const t = String(text || "").trim(); if (smallTalk(t)) return false;
  const KN = window.MeridianKnowledge;
  return !!(KN && KN.isTask(t)) || /\?\s*$/.test(t) || ASK_RX.test(t.replace(OPEN_RX, "").trim());
}
/* one search, the top two pages read, as text for the model; noCard adds the web-answer rule */
function webBlock(q, noCard, lite) {
  const r = webSearch(q);
  if (!r.items.length) return { text: "", sources: [], engine: r.engine, err: r.err || "nothing found" };
  const sources = [];
  let w = (noCard ? "No recipe card covers this question. Answer from these web results and cite each fact as [n]; what the results do not say is UNFILLED.\n\n" : "")
    + "Web results (" + r.engine + ", " + new Date().toISOString().slice(0, 10) + ") for: " + q + "\n";
  r.items.slice(0, lite ? 3 : r.items.length).forEach(function (it, i) { w += "\n[" + (i + 1) + "] " + it.title + "\n" + it.url + "\n" + (lite ? String(it.snip).slice(0, 200) : it.snip) + "\n"; sources.push({ t: it.title, u: it.url }); });
  if (!lite) for (let i = 0; i < Math.min(2, r.items.length); i++) { const body = readPage(r.items[i].url); if (body) { w += "\nPage [" + (i + 1) + "] text: " + body + "\n"; sources[i].read = true; } }
  return { text: w, sources: sources, engine: r.engine };
}
/* a web answer to a question no card covers becomes an ICM learned card (meridian-learn.js improves a close card instead
   of adding one). Only the sources the answer cites go in; an answer that cites none is E0 and is not saved (31_triangulate). */
function saveWebCard(question, answer, ctx, model) {
  const ML = window.MeridianLearn; if (!ML) return null;
  const a = String(answer || "");
  const cited = (ctx.sources || []).filter(function (s, k) {
    return new RegExp("\\[(?:\\d+\\s*[,;]\\s*)*" + (k + 1) + "(?:\\s*[,;]\\s*\\d+)*\\]").test(a) || (s.u && a.indexOf(s.u) >= 0);
  }).map(function (s) { return s.u; });
  if (!cited.length) return null;
  let cat = "general";
  try { const KN = window.MeridianKnowledge, near = KN ? KN.search(question, { kinds: ["fix"], status: ["proven"], k: 1 })[0] : null; if (near && near.cover >= 0.5) cat = near.card.cat; } catch (e) {}
  const q = String(question || "").trim();
  let r = null;
  try {
    r = ML.save({ title: q.split("\n")[0].slice(0, 120), intent: q.slice(0, 600),
      context: "Web answer in Meridian Chat (" + ctx.engine + ", " + new Date().toISOString().slice(0, 10) + "), model " + model + ". Not run on the phone.",
      method: a, sources: cited, category: cat, grade: "E" + Math.min(3, cited.length), from: "web",
      keys: String(ctx.query || "").toLowerCase().split(/\s+/).filter(function (w) { return w.length > 2; }).slice(0, 12) },
      LEARN_IO);
  } catch (e) { r = null; }
  if (r) toast((r.merged ? "Learned card updated: " : "Learned card saved: ") + r.card.id);
  return r;
}
function webGet(url, h, v) { const off = window.MeridianOffline ? MeridianOffline(url) : ""; if (off) return "ERR " + off; try { return String(MeridianPhone.webGet(url, h || "", v || "")); } catch (e) { return "ERR " + (e.message || e); } }
function stripHtml(h) { return String(h || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(); }
function parseDdgLite(h) {
  const out = []; const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*class=["']result-link["'][^>]*>([\s\S]*?)<\/a>|<a\b[^>]*class=["']result-link["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const snips = []; const rs = /class=["']result-snippet["'][^>]*>([\s\S]*?)<\/td>/gi; let sm;
  while ((sm = rs.exec(h))) snips.push(stripHtml(sm[1]));
  let m, i = 0;
  while ((m = re.exec(h)) && out.length < 5) {
    let u = m[1] || m[3]; const title = stripHtml(m[2] || m[4]); const snip = snips[i++] || "";
    const um = u.match(/[?&]uddg=([^&]+)/); if (um) { try { u = decodeURIComponent(um[1]); } catch (e) {} }
    if (/^\/\//.test(u)) u = "https:" + u;
    if (!/^https?:\/\//.test(u) || /duckduckgo\.com/.test(u)) continue;
    out.push({ title: title, url: u, snip: snip });
  }
  return out;
}
function parseLinks(h, own) {
  const out = [], seen = {}; const re = /<a\b[^>]*href=["'](https?:\/\/[^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(h)) && out.length < 5) {
    const u = m[1].replace(/&amp;/g, "&"); const title = stripHtml(m[2]); let host = "";
    try { host = new URL(u).hostname; } catch (e) { continue; }
    if (!title || title.length < 4 || host === own || seen[u]) continue;
    seen[u] = true; out.push({ title: title, url: u, snip: "" });
  }
  return out;
}
function webCopy() { return WEB_COPY[uiLang()] || WEB_COPY.en; }
function webEngine() { return (X.engine && ENGINES[X.engine] ? X.engine : "") || (X.braveKey ? "brave" : "ddg"); }   /* an engine the owner removed falls back */
function webEngineName() { const e = ENGINES[webEngine()]; return e ? e.name : webEngine(); }
/* the chosen engine first, then Brave (with a key), then DuckDuckGo */
function webSearch(q) {
  const order = [webEngine(), "brave", "ddg"].filter(function (k, i, a) { return ENGINES[k] && a.indexOf(k) === i; });
  let last = { engine: ENGINES[order[0]].name, items: [], err: "no results" };
  for (let i = 0; i < order.length; i++) {
    const en = ENGINES[order[i]]; if (!en.ready()) continue;
    let r; try { r = en.run(q); } catch (e) { r = { err: "bad answer from " + en.name }; }
    if (r.items && r.items.length) return { engine: en.name, items: r.items };
    last = { engine: en.name, items: [], err: r.err || "no results" };
  }
  return last;
}
function readPage(url) {
  let t = ""; try { t = String(MeridianPhone.meshReadPage(url) || ""); } catch (e) { t = ""; }
  if (/^(That page|The page was empty)/.test(t)) return "";
  return t.replace(/\s+/g, " ").slice(0, 2200);
}
/* the words of a message that carry its meaning (filler and stop words out), for a web search */
function webKeywords(text) {
  const t = String(text || "").replace(/\b(please|search( the web)?( for)?|google|look ?up|can you|could you|tell me|i want to know|molim te|pretra[žz]i|na[đd]i)\b/gi, " ");
  const w = t.split(/\s+/).map(function (x) { return x.replace(/^[^\w#+.-]+|[^\w#+.-]+$/g, ""); }).filter(function (x) { return x && (x.length > 2 || /\d/.test(x)) && !STOP.has(x.toLowerCase()); });
  return (w.slice(0, 12).join(" ") || String(text || "").trim()).slice(0, 200);
}
