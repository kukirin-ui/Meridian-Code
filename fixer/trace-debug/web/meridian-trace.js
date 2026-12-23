/* MERIDIAN_TRACE  meridian-trace.js (3.0.00, Parallel's own file): training traces for the owner's own models.
   Off by default. When the owner switches it on (Diagnose > Generator > Training traces), every model attempt of the fix
   ladder is kept with what the Sandbox measured for it:
     the exact system and user prompt the seat got, the raw reply (thinking included), the role (fixer, helper, judge),
     the model, the temperature, the reply form (whole / region), the cards the ICM router added, and the verdict
     (pass, build failure, crash, wrong output, too slow, no candidate, repeat, Sandbox error) with its reason.
   Why: the calibration (meridian-diag-fix.js) keeps only counts. A count cannot train a model; a prompt, a reply and a
   real Sandbox verdict can (supervised examples from passes, preference pairs pass vs fail on the same case).
   Rules:
     - Nothing leaves the phone. Records go to Termux, ~/meridian-train/traces-YYYYMMDD.jsonl, one JSON object a line.
     - Secrets are masked before a record is stored (keys, tokens, private keys, password= lines).
     - The verdict is only ever the Sandbox's (C8): a model's own claim is kept as text, never as a result.
     - Records wait in a small local queue until Termux takes them; a record that cannot be kept is counted as lost and
       shown as lost, never dropped silently.
     - Not Core knowledge, not a card, not a lesson: traces never change what the suite knows or trusts (C2).
   API: window.MeridianTrace.on() / set(bool) / capture(p, raw, info) / record(caseObj, fx, verdict, by, why) / flush() /
        stats() / html() */
(function (W) {
  "use strict";
  var KEY = "md-trace", QUEUE = "md-trace-queue", STATS = "md-trace-stats";
  var FIELD_MAX = 64000;          /* one prompt or reply; longer text keeps its start and end, the cut is marked */
  var CHUNK = 32000;              /* base64 characters per Termux job (a multiple of 4: each piece decodes on its own) */
  var QUEUE_MAX_BYTES = 1500000;  /* localStorage holds about 5 MB for the whole page; the queue keeps well under it */
  var FLUSH_AT = 5;               /* records in the queue that start a write to Termux */

  function ls() { try { return W.localStorage || null; } catch (e) { return null; } }
  function readJ(k, d) { var s = ls(); try { var x = s ? JSON.parse(s.getItem(k) || "null") : null; return x == null ? d : x; } catch (e) { return d; } }
  function writeJ(k, v) { var s = ls(); try { if (s) { s.setItem(k, JSON.stringify(v)); return true; } } catch (e) { } return false; }

  function on() { var s = ls(); try { return !!s && s.getItem(KEY) === "on"; } catch (e) { return false; } }
  function set(v) { var s = ls(); try { if (s) s.setItem(KEY, v ? "on" : "off"); } catch (e) { } return on(); }

  /* ---------- secrets out ---------- */
  var SECRETS = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g,
    /\bhf_[A-Za-z0-9]{20,}/g,
    /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
    /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bAIza[0-9A-Za-z_-]{30,}/g,
    /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
    /\bgsk_[A-Za-z0-9]{20,}/g,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g
  ];
  var ASSIGN = /((?:api[_-]?key|access[_-]?token|auth[_-]?token|secret|password|passwd|bearer)["']?\s*[:=]\s*["']?|Bearer\s+)([^"'\s,;]{6,})/gi;
  /* 3.0.1.4: the family's one sanitizer (shared/web/meridian-secrets.js) when it is loaded; this list stays as the fallback */
  function mask(t) {
    try { var S = MeridianPage.need("secrets"); if (S && typeof S.count === "function") return S.count(t); } catch (e) { }
    var s = String(t == null ? "" : t), n = 0;
    SECRETS.forEach(function (re) { s = s.replace(re, function () { n++; return "<SECRET>"; }); });
    s = s.replace(ASSIGN, function (m, a, b) { if (b === "<SECRET>") return m; n++; return a + "<SECRET>"; });
    return { text: s, masked: n };
  }
  function cap(t) {
    var s = String(t == null ? "" : t);
    if (s.length <= FIELD_MAX) return s;
    var half = Math.floor((FIELD_MAX - 40) / 2);
    return s.slice(0, half) + "\n<TRACE CUT " + (s.length - 2 * half) + " CHARS>\n" + s.slice(s.length - half);
  }

  /* ---------- capture: what the seat got and what it answered (meridian-diag-fix.js sample) ---------- */
  function capture(p, raw, info) {
    if (!on()) return null;
    p = p || {}; info = info || {};
    return {
      system: String(p.system || ""), user: String(p.user || ""), reply: String(raw == null ? "" : raw),
      temperature: Number(info.temperature), form: String(info.form || ""), lang: String(info.lang || ""),
      maxTokens: Number(p.maxTokens) || null, preset: String(p.preset || ""), think: !!p.isReason,
      cards: (info.cards || []).map(function (c) { return c && (c.id || c) ? String(c.id || c).slice(0, 80) : ""; }).filter(Boolean).slice(0, 8)
    };
  }

  /* ---------- the verdict, in words a dataset can group by ---------- */
  function outcome(fx, v) {
    if (!fx || !fx.changed) return fx && fx.repeat ? "repeat" : "no-candidate";
    if (!v) return "unverified";
    if (v.error) return "sandbox-error";
    if (v.pass) return "pass";
    if (v.skipped) return "skipped";
    if (v.timedOut) return "too-slow";
    if (v.phase === "build") return "build-fail";
    if (Number(v.exit) !== 0 && String(v.err || "").trim()) return "crash";
    return "wrong-output";
  }

  /* ---------- the queue and the stats ---------- */
  function stats() {
    var s = readJ(STATS, null) || { recorded: 0, written: 0, lost: 0, masked: 0, lastFile: "", lastError: "", byOutcome: {} };
    s.on = on(); s.queued = readJ(QUEUE, []).length; return s;
  }
  function saveStats(s) { var c = Object.assign({}, s); delete c.on; delete c.queued; writeJ(STATS, c); }
  function day() { var d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }

  function record(c, fx, v, by, why) {
    if (!on() || !fx || !fx.trace) return false;
    c = c || {}; var t = fx.trace, st = stats(), n = 0;
    function m(x) { var r = mask(x); n += r.masked; return cap(r.text); }
    var out = outcome(fx, v), rec = {
      v: 1, at: new Date().toISOString(), app: "parallel", source: "autofeed",
      case: String(c.id || "").slice(0, 120), lang: t.lang || String(c.lang || ""), family: String(c.family || c.kind || "").slice(0, 60),
      role: String(fx.role || by || "fixer"), line: by === "helper" ? 2 : by === "judge" ? 3 : 1,
      model: String(fx.model || "").slice(0, 120), temperature: isFinite(t.temperature) ? t.temperature : null,
      form: t.form, preset: t.preset, think: t.think, maxTokens: t.maxTokens, cards: t.cards,
      system: m(t.system), user: m(t.user), reply: m(t.reply),
      changed: !!fx.changed, repeat: !!fx.repeat, note: m(String(fx.note || "").slice(0, 600)),
      verdict: { outcome: out, pass: !!(v && v.pass), phase: v && v.phase || "", exit: v && v.exit != null ? Number(v.exit) : null,
                 ms: v && v.ms != null ? Number(v.ms) : null, why: String(why || "").replace(/^\s*\(|\)\s*$/g, "").slice(0, 200),
                 diff: m(String(v && (v.diff || v.err) || "").slice(0, 2000)) },
      masked: n
    };
    var line = JSON.stringify(rec), q = readJ(QUEUE, []);
    st.recorded++; st.masked += n; st.byOutcome[out] = (st.byOutcome[out] || 0) + 1;
    q.push(line);
    var bytes = q.reduce(function (s, x) { return s + x.length; }, 0);
    while (bytes > QUEUE_MAX_BYTES && q.length > 1) { bytes -= q.shift().length; st.lost++; st.lastError = "Termux did not take the traces in time; the oldest were lost."; }
    if (!writeJ(QUEUE, q)) { st.lost++; st.lastError = "The phone's page storage is full; one trace was lost."; }
    saveStats(st);
    if (q.length >= FLUSH_AT) flush();
    return true;
  }

  /* ---------- to Termux: base64 pieces appended to today's file ---------- */
  function b64(s) {
    if (typeof W.btoa === "function") return W.btoa(unescape(encodeURIComponent(s)));
    if (typeof Buffer !== "undefined") return Buffer.from(s, "utf8").toString("base64");
    throw new Error("no base64 encoder");
  }
  var busy = null;
  function flush() {
    if (busy) return busy;
    var q = readJ(QUEUE, []);
    if (!q.length) return Promise.resolve({ ok: true, written: 0 });
    if (!W.MeridianEngines || !W.MeridianEngines.has("run", "script")) return Promise.resolve({ ok: false, why: "Termux is not linked; the traces wait in the queue." });
    var take = q.slice(), data = b64(take.join("\n") + "\n"), file = "$HOME/meridian-train/traces-" + day() + ".jsonl", parts = [];
    for (var i = 0; i < data.length; i += CHUNK) parts.push(data.slice(i, i + CHUNK));
    var k = 0;
    function next() {
      if (k >= parts.length) return Promise.resolve(true);
      var cmd = "mkdir -p \"$HOME/meridian-train\" && printf '%s' '" + parts[k] + "' | base64 -d >> \"" + file + "\" && echo TRACE_OK";
      return W.MeridianEngines.script(cmd, 30, { from: "fixer", quiet: true }).then(function (r) {
        if (!/TRACE_OK/.test(String(r && r.out || ""))) throw new Error("Termux did not write the traces: " + String(r && r.out || "").trim().slice(-160));
        k++; return next();
      });
    }
    busy = next().then(function () {
      var now = readJ(QUEUE, []), st = stats();
      writeJ(QUEUE, now.slice(take.length));   /* records added while writing stay queued */
      st.written += take.length; st.lastFile = "~/meridian-train/traces-" + day() + ".jsonl"; st.lastError = "";
      saveStats(st); busy = null; return { ok: true, written: take.length, file: st.lastFile };
    }, function (e) {
      var st = stats(); st.lastError = String(e && e.message || e).slice(0, 200);
      /* a piece that was half written leaves a partial line; the dataset builder skips lines that are not JSON */
      saveStats(st); busy = null; return { ok: false, why: st.lastError };
    });
    return busy;
  }

  /* ---------- the panel under Diagnose > Generator ---------- */
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function html() {
    var s = stats(), by = Object.keys(s.byOutcome || {}).map(function (k) { return k + " " + s.byOutcome[k]; }).join(" · ");
    return '<div class="gntrace" id="gntrace">'
      + '<div class="row kbtns" style="justify-content:space-between"><b>' + esc("Training traces") + '</b>'
      + '<button type="button" class="gnsw" role="switch" data-trace="toggle" aria-checked="' + s.on + '"><i></i><span>' + esc(s.on ? "On" : "Off") + '</span></button></div>'
      + '<p class="pmfine">' + esc("Keeps each model attempt (prompt, reply, Sandbox verdict) in Termux, ~/meridian-train/, to train your own models. Secrets are masked; nothing leaves the phone.") + '</p>'
      + '<p class="pmfine">' + esc("Recorded " + s.recorded + " · written " + s.written + " · waiting " + s.queued + " · lost " + s.lost + (s.masked ? " · secrets masked " + s.masked : "")) + '</p>'
      + (by ? '<p class="pmfine">' + esc(by) + '</p>' : "")
      + (s.lastError ? '<p class="pmfine">' + esc("Last problem: " + s.lastError) + '</p>' : "")
      + (s.queued ? '<button type="button" class="ghost" data-trace="flush">' + esc("Write now") + '</button>' : "")
      + '</div>';
  }

  W.MeridianTrace = { on: on, set: set, capture: capture, record: record, flush: flush, stats: stats, html: html, outcome: outcome, mask: function (t) { return mask(t).text; } };
})(typeof window !== "undefined" ? window : globalThis);
