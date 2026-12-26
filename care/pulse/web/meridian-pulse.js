/* MERIDIAN_PULSE  meridian-pulse.js 3.0.00: the suite watching itself and the world, in every app (pinned per app).

   One record, in Meridian Core (shared data, the same for every app; nothing is copied into an app):
     pulse.know    one snapshot of the knowledge per day: cards by status, questions answered, learned cards, the owner's
                   corrections, sources checked, cards proven by work on this phone
     pulse.adapt   each adapter's day (uses, passed, failed), folded from Core's evr.adapter, which keeps only its newest 100:
                   the history stays after the events are gone (pulse.adseen marks how far it was folded)
     radar.item    the Morning Radar's items (NullCloud collects them, NcRadar); ranked here against the One Knowledge Tree
   Read where they already are, never a second reader: the models' scores from the Mind's arms (Model Lab writes
   chat:model:<test>|<model>), the phone from Core's telemetry (tlm.phone), the trust from MeridianCards.

   MeridianPulse.knowledge()    the knowledge right now          snapshot()  today's snapshot into Core (once in 6 h)
   MeridianPulse.history(n)     the snapshots, oldest first      growth()    what changed in 1 and 7 days
   MeridianPulse.models()       {test: [{name, score, n}]}, best first, from the arms
   MeridianPulse.fold() / adapters()   the adapters' days; per slot: 7-day uses and pass rate, a 14-day series
   MeridianPulse.radar(n)       the Radar's items, ranked: closeness to the tree, newness, the phone's own stack
   MeridianPulse.phone()        {hot, temp, ram, battery, at} from Core's telemetry, or null
   MeridianPulse.advice()       the upgrade advisor: what to do next, each with the evidence it rests on
   MeridianPulse.due()          is there a morning brief waiting (cheap: the Deck asks it for the orb's sun)
   MeridianPulse.morning()      one screen's worth: growth, the Radar's top, the advice, the phone
   Without Core everything answers empty: the apps keep working on their own. No model anywhere here. */
(function (W) {
  "use strict";
  if (W.MeridianPulse) return;
  var DAY = 864e5, SNAP_EVERY = 6 * 3600e3;

  /* ---------------------------------------------------------------- Core's shared data */
  function core() { try { var d = W.MeridianData; return d && typeof d.list === "function" && String(d.available()) === "1" ? d : null; } catch (e) { return null; } }
  function list(ns) {
    var d = core(), out = {}; if (!d) return out;
    try { var o = JSON.parse(d.list(ns) || "{}"); Object.keys(o).forEach(function (k) { try { out[k] = JSON.parse(o[k]); } catch (e) { } }); } catch (e) { }
    return out;
  }
  function get(ns, k) { var d = core(); if (!d) return null; try { var v = d.get(ns, k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function put(ns, k, v) { var d = core(); if (!d) return false; try { d.put(ns, k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function day(t) { var d = new Date(t || Date.now()); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }

  /* ---------------------------------------------------------------- knowledge */
  /* what one screen asks for several times in a row (the brief, the advice, the growth) is read once and kept for half a
     minute; new cards, new news and Core's edits drop it */
  var HOLD = 30000, held = {};
  function once(name, make) { var h = held[name], t = Date.now(); if (h && t - h.at < HOLD && t >= h.at) return h.v; var v = make(); held[name] = { at: t, v: v }; return v; }
  function drop() { held = {}; }
  try { ["meridian-pack", "meridian-radar"].forEach(function (n) { W.addEventListener(n, drop); }); } catch (e) { }
  function knowledge() { return once("knowledge", readKnowledge); }
  function readKnowledge() {
    var K = W.MERIDIAN_KNOWLEDGE_DATA, cs = K && Array.isArray(K.cards) ? K.cards : [];
    if (!cs.length) return null;
    var C = W.MeridianCards, L = W.MeridianLearn, by = {}, qa3 = 0, qaAny = 0, perBranch = {};
    cs.forEach(function (c) {
      by[c.status] = (by[c.status] || 0) + 1;
      var n = (c.qa || []).length; if (n >= 3) qa3++; if (n) qaAny++;
      var b = C && C.branchOf ? C.branchOf(c) : null;
      if (b) { var x = perBranch[b.id] = perBranch[b.id] || { id: b.id, name: b.name, cards: 0, noQa: 0 }; x.cards++; if (!n) x.noQa++; }
    });
    var all = L ? L.all().filter(function (e) { return !e.deleted; }) : [], edits = all.filter(function (e) { return e.target; });
    var runs = C && C.provenRuns ? C.provenRuns() : {};
    return {
      day: day(), at: Date.now(), cards: cs.length, by: by, qa3: qa3, qaAny: qaAny,
      learned: all.length - edits.length,
      corrections: edits.filter(function (e) { return e.edit === "correct"; }).length,
      sourced: edits.filter(function (e) { return /^VERIFIED/.test(String(e.grade || "")); }).length,
      tested: edits.filter(function (e) { return e.edit === "tested"; }).length,
      provenByWork: Object.keys(runs).length,
      branches: Object.keys(perBranch).map(function (k) { return perBranch[k]; })
    };
  }
  function snapshot(force) {
    var k = force ? readKnowledge() : knowledge(); if (!k) return null;
    var was = get("pulse.know", k.day);
    if (!force && was && Date.now() - (was.at || 0) < SNAP_EVERY) return was;
    var keep = {}; Object.keys(k).forEach(function (x) { if (x !== "branches") keep[x] = k[x]; });   /* the branches are re-read live; the record keeps the totals */
    put("pulse.know", k.day, keep);
    return keep;
  }
  function history(n) {
    var o = list("pulse.know");
    return Object.keys(o).sort().map(function (k) { return o[k]; }).slice(-(n || 90));
  }
  function delta(now, then) {
    if (!now || !then) return null;
    function d(f) { return (now[f] || 0) - (then[f] || 0); }
    function s(st) { return ((now.by || {})[st] || 0) - ((then.by || {})[st] || 0); }
    return { cards: d("cards"), learned: d("learned"), qa3: d("qa3"), corrections: d("corrections"), sourced: d("sourced"), tested: d("tested"), provenByWork: d("provenByWork"), proven: s("proven"), verified: s("verified") };
  }
  function growth() {
    var h = history(30), now = knowledge(); if (!now) return null;
    function before(days) { var cut = day(Date.now() - days * DAY), r = null; h.forEach(function (x) { if (x.day <= cut) r = x; }); return r; }
    return { now: now, day: delta(now, before(1)), week: delta(now, before(7)), days: h.length };
  }

  /* ---------------------------------------------------------------- models: the Mind's arms (Model Lab's measured scores) */
  function arms() {
    try { if (W.MeridianMind && MeridianMind.mirror) { var m = MeridianMind.mirror(); if (m && Array.isArray(m.arms)) return m.arms; } } catch (e) { }
    try { var d = W.MeridianData; if (d && typeof d.mirrorSection === "function") { var a = JSON.parse(d.mirrorSection("arms") || "[]"); if (Array.isArray(a)) return a; } } catch (e) { }
    return [];
  }
  var TEST = { speed: "Speed", tools: "Tool calling", code: "Code", json: "Structured output", reason: "Reasoning", lang: "Croatian", recall: "Recall", math: "Maths", write: "Writing" };
  function models() {
    var out = {};
    arms().forEach(function (a) {
      var m = /^chat:model:([a-z0-9_-]+)\|(.+)$/.exec(String(a.key || "")); if (!m || !(a.n > 0)) return;
      (out[m[1]] = out[m[1]] || []).push({ name: m[2], score: a.mean || 0, n: a.n });
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (x, y) { return y.score - x.score || y.n - x.n; }); });
    return out;
  }

  /* ---------------------------------------------------------------- adapters: Core's newest 100 events, kept as days */
  function fold() {
    var B = W.MeridianBus; if (!B || !B.inbox || !core()) return 0;
    var ev = []; try { ev = B.inbox("evr.adapter") || []; } catch (e) { ev = []; }
    var mark = get("pulse.adseen", "last") || { at: 0 }, top = mark.at, days = {}, n = 0;
    ev.forEach(function (e) {
      var d = e && e.data, at = d && (d.at || e.at); if (!d || !d.slot || !(at > mark.at)) return;
      var key = day(at) + "|" + d.slot, x = days[key] = days[key] || get("pulse.adapt", key) || { day: day(at), slot: d.slot, used: 0, missing: 0, pass: 0, fail: 0, errs: [] };
      if (d.kind === "used" || d.kind === "missing" || d.kind === "pass" || d.kind === "fail") x[d.kind]++;
      if (d.kind === "fail" && d.err) { x.errs.unshift(String(d.err).slice(0, 120)); x.errs = x.errs.slice(0, 3); }
      top = Math.max(top, at); n++;
    });
    Object.keys(days).forEach(function (k) { put("pulse.adapt", k, days[k]); });
    if (top > mark.at) put("pulse.adseen", "last", { at: top });
    return n;
  }
  function adapters() {
    var o = list("pulse.adapt"), per = {}, cut7 = day(Date.now() - 7 * DAY), cut14 = Date.now() - 14 * DAY;
    Object.keys(o).forEach(function (k) {
      var x = o[k], s = per[x.slot] = per[x.slot] || { slot: x.slot, used7: 0, pass7: 0, fail7: 0, missing7: 0, series: {}, errs: [] };
      if (x.day >= cut7) { s.used7 += x.used; s.pass7 += x.pass; s.fail7 += x.fail; s.missing7 += x.missing; s.errs = s.errs.concat(x.errs || []).slice(0, 3); }
      if (new Date(x.day).getTime() >= cut14) s.series[x.day] = (x.pass + x.fail) ? x.pass / (x.pass + x.fail) : null;
    });
    return Object.keys(per).map(function (k) {
      var s = per[k], done = s.pass7 + s.fail7; s.rate7 = done ? s.pass7 / done : null;
      var days = []; for (var i = 13; i >= 0; i--) days.push(s.series[day(Date.now() - i * DAY)]); s.series = days;
      return s;
    }).sort(function (a, b) { return b.used7 - a.used7; });
  }

  /* ---------------------------------------------------------------- the Radar, ranked against the tree */
  var STACK = /\b(llama\.?cpp|gguf|ggml|termux|android|qwen|gemma|llama|mistral|phi|lora|quantiz|vulkan|opencl|adreno|mali|xclipse|exynos|snapdragon|npu|on-device|edge|whisper|sherpa|kotlin|webview)\b/i;
  /* How close an item is to the tree is worked out once per item, by NullCloud in the background when it collects it (NcRadar
     near: {id, cover, score} of the best card). It is only read here: asking Core for it from the page meant one search of the
     whole library per item, one after another, with the page standing still, at every start and at every drawing of Chat. */
  function radar(n) { return once("radar", rankRadar).slice(0, n || 40); }
  function rankRadar() {
    var o = list("radar.item"), MK = W.MeridianKnowledge, C = W.MeridianCards, now = Date.now(), seen = get("radar.meta", "seen") || { at: 0 };
    var items = Object.keys(o).map(function (k) {
      var x = o[k]; if (!x || !x.title || !x.url) return null;
      var rel = 0, branch = null;
      try {
        var near = x.near;
        if (near && near.id) { rel = Math.min(1, near.cover || near.score / 20 || 0); var c = MK && MK.card ? MK.card(near.id) : null; branch = c && C && C.branchOf ? C.branchOf(c) : null; }
      } catch (e) { }
      var age = Math.max(0, now - (x.at || x.seen || now)), fresh = Math.exp(-age / (3 * DAY)), stack = STACK.test(x.title + " " + (x.text || "")) ? 1 : 0;
      return { key: k, title: x.title, url: x.url, src: x.src || "", area: x.area || "", at: x.at || x.seen || 0, text: x.text || "",
        score: 0.45 * rel + 0.35 * fresh + 0.2 * stack, rel: rel, stack: !!stack, fresh: fresh, branch: branch, isNew: (x.seen || 0) > seen.at,
        release: /\/releases?\b|\brelease\b|^v?\d+\.\d+|^b\d{3,}/i.test(x.url + " " + x.title) && /github\.com/.test(x.url) };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
    return items;
  }
  function radarState() { return get("radar.meta", "last") || null; }
  function radarSeen() { put("radar.meta", "seen", { at: Date.now() }); drop(); }

  /* ---------------------------------------------------------------- the phone, from Core's telemetry */
  function phone() {
    var t = null;
    try { if (W.MeridianTelemetry) t = MeridianTelemetry.latest(); } catch (e) { }
    try { if (!t && W.MeridianBus && MeridianBus.read) { var e2 = MeridianBus.read("tlm.phone"); t = e2 && e2.data; } } catch (e) { }
    try { if (!t && W.MeridianData && MeridianData.get) { var e3 = JSON.parse(MeridianData.get("port.tlm.phone", "v") || "null"); t = e3 && e3.data; } } catch (e) { }   /* Core's own page: no bus, the same port */
    if (!t) return null;
    var temp = Number(t.heat) || 0;   /* the phone's one temperature, chosen in Core (hardware/system PhoneTlm.heat) */
    var ram = t.memTotal ? 1 - (t.memAvail || 0) / t.memTotal : null;
    return { temp: temp || null, ram: ram, avail: t.memAvail || 0, total: t.memTotal || 0, battery: t.battery == null ? null : t.battery, hot: temp >= 45, tight: ram != null && ram > 0.88, at: t.at || 0 };
  }

  /* ---------------------------------------------------------------- the upgrade advisor */
  /* each piece of advice says what to do, why, the evidence (numbers from this phone), and where to do it */
  function advice() {
    var out = [], k = knowledge(), g = growth(), ad = adapters(), md = models(), rd = radar(60), ph = phone();
    if (k) {
      var thin = k.branches.filter(function (b) { return /^(1|4|5)\./.test(b.id) && b.cards <= 2; }).sort(function (a, b) { return a.cards - b.cards; }).slice(0, 3);
      thin.forEach(function (b) { out.push({ id: "thin:" + b.id, kind: "knowledge", weight: 0.7, title: "Learn " + b.name, why: "This branch has " + b.cards + (b.cards === 1 ? " card" : " cards") + ".", go: { app: "nullcloud", label: "Open NullCloud · Learn" } }); });
      var gap = k.branches.filter(function (b) { return b.noQa >= 5; }).sort(function (a, b) { return b.noQa - a.noQa; })[0];
      if (gap) out.push({ id: "qa:" + gap.id, kind: "knowledge", weight: 0.5, title: "Add questions in " + gap.name, why: gap.noQa + " of its " + gap.cards + " cards answer no question yet: chat finds them less often.", go: { tree: gap.id, label: "Open the branch" } });
    }
    if (g && g.week && g.days >= 7 && !g.week.learned && !g.week.corrections && !g.week.qa3 && !g.week.provenByWork) out.push({ id: "still", kind: "knowledge", weight: 0.6, title: "The knowledge did not grow this week", why: "No new learned card, question, correction or proven card in 7 days.", go: { app: "nullcloud", label: "Learn something in NullCloud" } });
    ad.forEach(function (s) {
      var done = s.pass7 + s.fail7;
      if (done >= 8 && s.rate7 < 0.6) out.push({ id: "adapter:" + s.slot, kind: "adapters", weight: 0.9 - s.rate7 / 2, title: "Retrain the " + s.slot + " adapter", why: "It passed " + Math.round(s.rate7 * 100) + "% of " + done + " jobs in 7 days." + (s.errs[0] ? " Last error: " + s.errs[0] : ""), go: { app: "chat", label: "Open Chat · Adapters" } });
      if (s.missing7 >= 5) out.push({ id: "missing:" + s.slot, kind: "adapters", weight: 0.55, title: "The " + s.slot + " adapter is missing", why: "Jobs asked for it " + s.missing7 + " times in 7 days and got the plain model.", go: { app: "chat", label: "Open Chat · Adapters" } });
    });
    Object.keys(md).forEach(function (t) {
      var l = md[t]; if (l.length < 2 || l[0].n < 2) return;
      var gapS = l[0].score - l[1].score; if (gapS < 0.15) return;
      out.push({ id: "model:" + t, kind: "models", weight: 0.4 + gapS / 2, title: "For " + (TEST[t] || t) + ", use " + l[0].name, why: Math.round(l[0].score * 100) + "% against " + Math.round(l[1].score * 100) + "% for " + l[1].name + ", measured on this phone.", go: { app: "chat", label: "Open Chat · Model Lab" } });
    });
    rd.filter(function (r) { return r.release && r.fresh > 0.4; }).slice(0, 2).forEach(function (r) {
      out.push({ id: "release:" + r.key, kind: "radar", weight: 0.65, title: r.title, why: "New from " + (r.src || "a project you use") + ". Measure it in Model Lab before you switch.", go: { url: r.url, label: "Read the release" } });
    });
    if (ph && ph.hot) out.push({ id: "hot", kind: "phone", weight: 0.95, title: "The phone is hot (" + Math.round(ph.temp) + " °C)", why: "Long model runs will slow down now. Heat Guard in Gaming can cap them.", go: { app: "gaming", label: "Open Gaming" } });
    if (ph && ph.tight) out.push({ id: "ram", kind: "phone", weight: 0.85, title: "Memory is nearly full (" + Math.round(ph.ram * 100) + "% used)", why: Math.round(ph.avail / 1048576) + " MB free. A model load may be killed.", go: { tray: true, label: "See what runs" } });
    return out.sort(function (a, b) { return b.weight - a.weight; });
  }

  /* the morning brief: one short line per thing that changed overnight, each opening its Pulse page. Shown once a day
     from 05:00 (the Radar has read its sources by then); seen when the Morning page is opened */
  function waits() { return new Date().getHours() >= 5 && (get("radar.meta", "brief") || {}).day !== day(); }
  /* is there a brief to show? Before 05:00, or once it was seen today, this is one small read and nothing else */
  function due() { return waits() && brief().lines.length > 0; }
  function brief() {
    var g = growth(), rd = radar(20).filter(function (r) { return r.isNew; }), ad = advice(), ph = phone(), w = [], lines = [];
    if (g && g.day) {
      var d = g.day;
      [["learned", "learned"], ["qa3", "fully answered"], ["corrections", "corrected"], ["sourced", "checked against a source"], ["provenByWork", "proven by work"]]
        .forEach(function (x) { if (d[x[0]] > 0) w.push(d[x[0]] + " " + x[1]); });
      lines.push({ kind: "knowledge", tab: "knowledge", text: w.length ? "Since yesterday: " + w.join(", ") + "." : "The knowledge did not change since yesterday." });
    }
    if (rd.length) lines.push({ kind: "radar", tab: "radar", text: rd.length + " new in the Radar: " + rd[0].title + (rd.length > 1 ? ", and " + (rd.length - 1) + " more." : ".") });
    if (ad[0]) lines.push({ kind: "upgrades", tab: "upgrades", text: "Do next: " + ad[0].title + "." });
    if (ph && ph.hot) lines.push({ kind: "phone", tab: "morning", text: "The phone is hot (" + Math.round(ph.temp) + " °C)." });
    else if (ph && ph.tight) lines.push({ kind: "phone", tab: "morning", text: "Memory is nearly full (" + Math.round(ph.ram * 100) + "% used)." });
    return { day: day(), lines: lines, due: lines.length > 0 && waits() };
  }
  function briefSeen() { put("radar.meta", "brief", { day: day(), at: Date.now() }); }

  function morning() {
    return { growth: growth(), radar: radar(5), advice: advice().slice(0, 4), phone: phone(), radarState: radarState() };
  }

  /* ---------------------------------------------------------------- start: today's snapshot and the adapters' days, quietly */
  function start() {
    setTimeout(function () { try { snapshot(false); fold(); } catch (e) { } }, 9000);
    try { document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(function () { try { snapshot(false); fold(); } catch (e) { } }, 3000); }); } catch (e) { }
  }
  if (W.document && W.document.readyState === "loading") W.document.addEventListener("DOMContentLoaded", start); else start();

  W.MeridianPulse = { knowledge: knowledge, snapshot: snapshot, history: history, growth: growth, models: models, TEST: TEST, fold: fold, adapters: adapters,
    radar: radar, radarState: radarState, radarSeen: radarSeen, phone: phone, advice: advice, morning: morning, brief: brief, due: due, briefSeen: briefSeen, day: day };
})(window);
