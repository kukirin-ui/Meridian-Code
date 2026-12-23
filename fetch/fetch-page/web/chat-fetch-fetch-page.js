/* This station's part of the Chat page (moved from the old apps/chat/web/chat.js; edited here from now on). */

/* ---------- web search: Brave (with a key) or DuckDuckGo lite, done by Chat ---------- */
const WEB_RX = /\b(search|google|look ?up|latest|newest|news|today|tonight|this week|current(ly)?|right now|price|cost of|weather|released?|who is|what happened|20[2-3]\d)\b/i;
/* 3.0.00 privacy: a turn that stays on the phone (a local model) never searches the web by itself. Only the owner's own
   words ("search", "look up", "google", "pretraži") or Web: on / Online when local fails send anything out. */
const WEB_ASKED = /\b(search|google|look ?up|on the web|online|internet|pretra[žz]i|potra[žz]i|guglaj|na webu|na internetu)\b/i;
/* 2.4.5: with no card, Chat searches for a task or a real question, never for small talk */
const ASK_RX = /^(what|who|whom|whose|which|when|where|why|how|is|are|was|were|do|does|did|can|could|should|will|would|explain|compare|define|list|[sš]to|[sš]ta|tko|ko|koji|koja|koje|kada|kad|gdje|za[sš]to|kako|koliko|je li|jel|da li|ima li|objasni|usporedi)\b/i;
const ENGINES = {
  ddg: { name: "DuckDuckGo", ready: function () { return true; }, run: async function (q) { const h = await webGet("https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q)); if (/^ERR/.test(h)) return { err: h }; return { items: parseDdgLite(h) }; } },
  brave: { name: "Brave", ready: function () { return !!X.braveKey; }, run: async function (q) {
    const r = await webGet("https://api.search.brave.com/res/v1/web/search?count=5&q=" + encodeURIComponent(q), "X-Subscription-Token", X.braveKey);
    if (/^ERR/.test(r)) return { err: r };
    return { items: ((JSON.parse(r).web || {}).results || []).slice(0, 5).map(function (x) { return { title: x.title, url: x.url, snip: stripHtml(x.description || "") }; }) };
  } },
  searx: { name: "SearXNG", ready: function () { return /^https:\/\//i.test(X.searxUrl || ""); }, run: async function (q) {
    const r = await webGet(String(X.searxUrl).replace(/\/+$/, "") + "/search?format=json&q=" + encodeURIComponent(q), "", "", X.searxUrl);
    if (/^ERR/.test(r)) return { err: r };
    return { items: (JSON.parse(r).results || []).slice(0, 5).map(function (x) { return { title: x.title, url: x.url, snip: stripHtml(x.content || "") }; }) };
  } },
  custom: { name: "Custom", ready: function () { return /^https:\/\/.*\{q\}/i.test(X.customUrl || ""); }, run: async function (q) {
    const u = String(X.customUrl).replace("{q}", encodeURIComponent(q)); const h = await webGet(u, "", "", X.customUrl);
    if (/^ERR/.test(h)) return { err: h };
    let own = ""; try { own = new URL(u).hostname; } catch (e) {}
    return { items: parseLinks(h, own) };
  } }
};
const WEB_COPY = { title: "Web search", intro: "Meridian Chat searches, reads the top two pages and sends them with your message, with the links. With no recipe card for a task or question, it answers from the web and saves what it learned as a learned card. Respects \"Block online unless a VPN\".", when: "When", auto: "Auto: live facts or no card", always: "Always", off: "Off", learned: "Learned cards",
    engine: "Search engine", custom: "Custom URL", searx: "SearXNG address", searxHint: "The instance must allow JSON results (format=json).", customUrl: "Search URL, {q} marks the question",
    saved: "(saved)", needed: "(needed)", optional: "(optional)", savedPaste: "Saved. Paste to replace", fallback: "If the chosen engine fails or finds nothing, Chat tries Brave (when a key is saved), then DuckDuckGo.",
    save: "Save", importEnv: "Import from Termux keys.env", removeBrave: "Remove Brave key", savedToast: "Web search saved",
    needUrl: "The custom URL must start with https:// and contain {q}", needSearx: "The SearXNG address must start with https://" };

/* ---------- research.web: whether the web is searched for a message, and the search ----------
   wanted: the message asks for the web, is about something current, is research (plan), or no card covers a real question.
   allowed: nothing here asks for it, but the owner's switches let a model ask for one search itself.
   no: the owner's switch, a VPN that is off, or a turn that stays on the phone (a local model): there only his own words send
   anything out. once: he tapped "search with the next message". quiet: nothing is looked up that the message does not ask for (a message with files). */
MeridianEngines.answer("research", "web", async function (i, ctx) {
  const t = String(i.text || ""), off = X.web === "off", leaves = !i.local || i.once === true || X.web === "on" || !!X.online || WEB_ASKED.test(t);
  let v = "no", why = "";
  if (!i.q) {
    const plan = i.plan === true && !off && leaves, asked = plan || i.once === true || X.web === "on" || !off && WEB_RX.test(t);
    const gap = !i.local && !i.quiet && i.noCard === true && !off && webAsk(t, i.task === true);
    if (!vpnOk()) why = "the owner allows the web only through a VPN";
    else if (!plan && !leaves) why = "this message stays on the phone";
    else if (asked || gap) v = "wanted";
    else if (off) why = "Web search is off";
    else v = "allowed";
    if (i.decide === true) return { verdict: v, why: why };
    if (v !== "wanted") return { verdict: "nothing", text: "", sources: [], engine: "", q: "", why: why || "the message does not ask for the web" };
  }
  const q = String(i.q || webKeywords(t)).slice(0, 200);
  if (ctx.signal) ctx.signal.addEventListener("abort", cancelPageFetches);
  const r = await webBlock(q, i.noCard === true, i.brief === true);
  return { verdict: r.text ? "found" : "nothing", text: r.text, sources: r.sources, engine: r.engine, q: q, why: r.err || "", evidence: r.sources.length + " results from " + r.engine };
});
function webAsk(t, task) { return task || /\?\s*$/.test(t) || ASK_RX.test(t.replace(OPEN_RX, "").trim()); }
/* one search, the top two pages read, as text for the model; noCard adds the web-answer rule */
async function webBlock(q, noCard, lite) {
  const generation = fetchGeneration;
  const r = await webSearch(q);
  if (generation !== fetchGeneration) return { text: "", sources: [], engine: r.engine, err: "cancelled" };
  if (!r.items.length) return { text: "", sources: [], engine: r.engine, err: r.err || "nothing found" };
  const sources = [];
  let w = (noCard ? "No recipe card covers this question. Answer from these web results and cite each fact as [n]; what the results do not say is UNFILLED.\n\n" : "")
    + "Web results (" + r.engine + ", " + new Date().toISOString().slice(0, 10) + ") for: " + q + "\n";
  r.items.slice(0, lite ? 3 : r.items.length).forEach(function (it, i) { w += "\n[" + (i + 1) + "] " + it.title + "\n" + it.url + "\n" + (lite ? String(it.snip).slice(0, 200) : it.snip) + "\n"; sources.push({ t: it.title, u: it.url }); });
  if (!lite) for (let i = 0; i < Math.min(2, r.items.length); i++) { if (generation !== fetchGeneration) break; const body = await readPage(r.items[i].url); if (generation !== fetchGeneration) break; if (body) { w += "\nPage [" + (i + 1) + "] text: " + body + "\n"; sources[i].read = true; } }
  return { text: w, sources: sources, engine: r.engine };
}
/* research.keep: a web answer to a question no card covers becomes a learned card (a close card is improved, not doubled). Only
   the sources the answer cites go in; an answer that cites none is E0 and is not kept (31_triangulate). */
MeridianEngines.answer("research", "keep", async function (i, ctx) {
  const a = String(i.answer || ""), q = String(i.question || "").trim();
  const cited = (i.sources || []).filter(function (s, k) {
    return new RegExp("\\[(?:\\d+\\s*[,;]\\s*)*" + (k + 1) + "(?:\\s*[,;]\\s*\\d+)*\\]").test(a) || (s.u && a.indexOf(s.u) >= 0);
  }).map(function (s) { return s.u; });
  if (!cited.length) throw new Error("Not kept: the answer cites none of its sources.");
  const near = await ctx.ask("knowledge", "find", { q: q, room: "small", learned: false });
  const cat = (near.output ? near.output.cards : []).filter(function (c) { return c.from === "library" && c.status === "proven" && c.category; })[0];
  const card = { title: q.split("\n")[0].slice(0, 120), intent: q.slice(0, 600),
    context: "Web answer in Meridian Chat (" + i.engine + ", " + new Date().toISOString().slice(0, 10) + "), model " + i.model + ". Not run on the phone.",
    method: a, sources: cited, category: cat ? String(cat.category) : "general", grade: "E" + Math.min(3, cited.length), from: "web",
    keys: String(i.q || "").toLowerCase().split(/\s+/).filter(function (w) { return w.length > 2; }).slice(0, 12) };
  const r = await ctx.ask("knowledge", "keep", { card: card, evidence: "Web sources cited: " + cited.join(", ").slice(0, 180) });
  if (!r.output) throw new Error(r.why || "Not kept.");
  toast((r.output.merged ? "Learned card updated: " : "Learned card saved: ") + r.output.id);
  return { verdict: "kept", id: r.output.id, merged: r.output.merged, evidence: r.evidence };
});
let fetchSerial = 0, fetchGeneration = 0;
const fetchPending = new Map();
window.__meridianFetchResult = function (id, value) { const done = fetchPending.get(id); if (!done) return; fetchPending.delete(id); done.resolve(String(value || "")); };
function bridgeFetch(method, args, signal) { return new Promise(function (resolve) { const id = "fetch-" + Date.now() + "-" + (++fetchSerial); fetchPending.set(id, { resolve: resolve });
  if (signal) signal.addEventListener("abort", function () { if (!fetchPending.delete(id)) return; try { MeridianPhone.cancelFetch(id); } catch (e) {} resolve("ERR cancelled"); }); try { MeridianPhone[method].apply(MeridianPhone, [id].concat(args)); } catch (e) { fetchPending.delete(id); resolve("ERR " + (e.message || e)); } }); }
/* Chat's Stop: every page being fetched, and a picture being made for the turn */
function cancelPageFetches() { fetchGeneration++; MeridianEngines.stop("chat-media"); try { MeridianPhone.cancelFetches(); } catch (e) {} fetchPending.forEach(function (p) { p.resolve("ERR cancelled"); }); fetchPending.clear(); }
function webGet(url, h, v, allowedOrigin) { const off = window.MeridianOffline ? MeridianOffline(url) : ""; if (off) return Promise.resolve("ERR " + off); return bridgeFetch("webGetAsync", [url, h || "", v || "", allowedOrigin || ""]); }
function stripHtml(h) { return String(h || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^<>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(); }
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
function webEngine() { return (X.engine && ENGINES[X.engine] ? X.engine : "") || (X.braveKey ? "brave" : "ddg"); }   /* an engine the owner removed falls back */
function webEngineName() { const e = ENGINES[webEngine()]; return e ? e.name : webEngine(); }
/* the chosen engine first, then Brave (with a key), then DuckDuckGo */
async function webSearch(q) {
  const generation = fetchGeneration;
  const order = [webEngine(), "brave", "ddg"].filter(function (k, i, a) { return ENGINES[k] && a.indexOf(k) === i; });
  let last = { engine: ENGINES[order[0]].name, items: [], err: "no results" };
  for (let i = 0; i < order.length; i++) {
    const en = ENGINES[order[i]]; if (!en.ready()) continue;
    let r; try { r = await en.run(q); } catch (e) { r = { err: "bad answer from " + en.name }; }
    if (generation !== fetchGeneration) return { engine: en.name, items: [], err: "cancelled" };
    if (r.items && r.items.length) return { engine: en.name, items: r.items };
    last = { engine: en.name, items: [], err: r.err || "no results" };
  }
  return last;
}
/* Chat's reader for research.read (meridian-research.js): cancellable, off the page's thread, 4000 characters a page */
MeridianResearch.via(function (url, signal) { return bridgeFetch("meshReadPageAsync", [url], signal).then(function (t) { return MeridianResearch.asText(url, t); }); });
async function readPage(url) {
  const r = await MeridianEngines.ask("research", "read", { url: url, chars: 2200 }, { from: "chat-web" });
  return r.output ? r.output.text.replace(/\s+/g, " ") : "";
}
/* the words of a message that carry its meaning (filler and stop words out), for a web search */
function webKeywords(text) {
  const t = String(text || "").replace(/\b(please|search( the web)?( for)?|google|look ?up|can you|could you|tell me|i want to know|molim te|pretra[žz]i|na[đd]i)\b/gi, " ");
  const w = t.split(/\s+/).map(function (x) { return x.replace(/^[^\w#+.-]+|[^\w#+.-]+$/g, ""); }).filter(function (x) { return x && (x.length > 2 || /\d/.test(x)) && !STOP.has(x.toLowerCase()); });
  return (w.slice(0, 12).join(" ") || String(text || "").trim()).slice(0, 200);
}
