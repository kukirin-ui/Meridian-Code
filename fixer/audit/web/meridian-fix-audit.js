/* MERIDIAN_FIX_AUDIT  meridian-fix-audit.js (fixer/audit): every fix attempt kept with its evidence, so a replay shows what
   was tried and why. Moved here from meridian-diag-fix.js (Diagnose) unchanged: the Sandbox and Diagnose both write to it,
   and neither owns it.

   window.MeridianFixAudit = {
     record(event) -> Promise<{ ok, seq, sealed, error? }>   append one event to the chain (seq, time, prev hash, SHA-256)
     read() -> [rows]                                       the rows kept in the page (the newest 400)
     verify() -> Promise<{ ok, count, ... }>                 the chain from its base is unbroken
     archiveWith(run)                                       run(cmd, timeoutMs): the Termux runner the oldest rows go to
   }
   The events hold no source code, prompts, credentials or raw model output (the callers' rule, kept). */
(function (W) {
  "use strict";
  /* 2.6.45: tamper-evident local audit chain. This is NOT immutable storage:
     local users/devtools can rewrite localStorage; verification detects accidental/partial edits.
     No source code, prompts, credentials, or raw model output are recorded. */
  var AUDIT_KEY = "md-audit-v2";
  function auditDigest(s) {
    if (W.crypto && W.crypto.subtle && W.TextEncoder) return W.crypto.subtle.digest("SHA-256", new W.TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    });
    return Promise.resolve("");
  }
  function auditRead() {
    try { var a = JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  /* 3.0.32 the chain grew without end in the page's storage and, once full, stopped every Sandbox run ("exceeded the quota").
     Now the page keeps the newest AUDIT_KEEP rows; the base (the seq and hash just before the first kept row) lets the
     chain still be verified, and the rows that leave go to Termux (~/.meridian/audit/md-audit-v2.jsonl), best effort. */
  var AUDIT_BASE = AUDIT_KEY + "-base", AUDIT_KEEP = 400;
  function auditBase() { try { var b = JSON.parse(localStorage.getItem(AUDIT_BASE) || "null"); return b && b.seq >= 0 && b.hash ? b : { seq: 0, hash: "GENESIS" }; } catch (e) { return { seq: 0, hash: "GENESIS" }; } }
  /* Rows that leave the page wait here until Termux says it has them: a row is let go of only then. The list is kept in the page's
     storage too, as far as it holds; OUT_KEEP is the most that waits, and what falls out of it is counted, not forgotten in silence. */
  var AUDIT_OUT = AUDIT_KEY + "-out", AUDIT_LOST = AUDIT_KEY + "-lost", OUT_KEEP = 2000, OUT_SEND = 25;
  var out = null, sending = false, runner = null;   /* the runner is handed in by whoever has one (the Sandbox: archiveWith) */
  function waiting() {
    if (!out) { try { out = JSON.parse(localStorage.getItem(AUDIT_OUT) || "[]"); } catch (e) { } if (!Array.isArray(out)) out = []; }
    return out;
  }
  function lostRows() { try { return Number(localStorage.getItem(AUDIT_LOST)) || 0; } catch (e) { return 0; } }
  function keepWaiting() {
    var w = waiting(), over = w.length - OUT_KEEP;
    if (over > 0) { w.splice(sending ? sending : 0, over); try { localStorage.setItem(AUDIT_LOST, String(lostRows() + over)); } catch (e) { } }
    try { localStorage.setItem(AUDIT_OUT, JSON.stringify(w)); return true; } catch (e) { return false; }   /* no room: they wait in memory */
  }
  function auditArchive(now) {
    var w = waiting();
    if (sending || !w.length || typeof runner !== "function" || !now && w.length < OUT_SEND) return;
    var rows = w.slice(0, 200), b64 = btoa(unescape(encodeURIComponent(rows.map(function (r) { return JSON.stringify(r); }).join("\n") + "\n"))), tried;
    sending = rows.length;
    try { tried = Promise.resolve(runner("mkdir -p $HOME/.meridian/audit && printf %s '" + b64 + "' | base64 -d >> $HOME/.meridian/audit/md-audit-v2.jsonl && echo OK", 30000)); }
    catch (e) { tried = Promise.resolve(null); }
    tried.then(function (r) { return !!r && /(^|\n)OK\s*(\n|$)/.test(String(typeof r === "string" ? r : r.out || "")); }, function () { return false; }).then(function (ok) {
      sending = false;
      if (!ok) return;   /* the next row, or the next runner, tries again */
      w.splice(0, rows.length); keepWaiting(); auditArchive();
    });
  }
  /* write the rows, letting the oldest go (to Termux) when the page's storage is full or the list is long. Base and rows belong together:
     when the rows cannot be written, the base goes back to what it was, or the chain would never verify again. */
  function auditSave(a) {
    var keep = a.length > AUDIT_KEEP ? AUDIT_KEEP : a.length, err = "", was = null;
    try { was = localStorage.getItem(AUDIT_BASE); } catch (e) { }
    while (keep >= 1) {
      var cut = a.length - keep, gone = a.slice(0, cut), rest = a.slice(cut);
      try {
        if (cut > 0) { var last = gone[gone.length - 1]; localStorage.setItem(AUDIT_BASE, JSON.stringify({ seq: last.seq, hash: String(last.hash || "") })); }
        localStorage.setItem(AUDIT_KEY, JSON.stringify(rest));
        if (cut > 0) { out = waiting().concat(gone); auditArchive(!keepWaiting()); }
        return { ok: true };
      } catch (e) {
        err = String(e && e.message || e); keep = Math.floor(keep / 2);
        try { if (cut > 0) { if (was == null) localStorage.removeItem(AUDIT_BASE); else localStorage.setItem(AUDIT_BASE, was); } } catch (e2) { }
        /* what waits for Termux gives its room up first: it is in memory, and it goes out now */
        if (waiting().length) { try { localStorage.removeItem(AUDIT_OUT); } catch (e3) { } auditArchive(true); }
      }
    }
    return { ok: false, error: err };
  }
  /* the callers' rule is that no source and no secret comes here; a text that carries one all the same is masked */
  function masked(v, S) {
    if (typeof v === "string") return S.mask(v);
    if (Array.isArray(v)) return v.map(function (x) { return masked(x, S); });
    if (v && typeof v === "object") { var o = {}; Object.keys(v).forEach(function (k) { o[k] = masked(v[k], S); }); return o; }
    return v;
  }
  var auditTail = Promise.resolve();
  function audit(ev) {
    var task = auditTail.then(function () {
      var a = auditRead(), base = auditBase(), prev = a.length ? String(a[a.length - 1].hash || "") : base.hash, S = null;
      try { S = MeridianPage.need("secrets"); } catch (e) { }
      /* the chain's own fields are the chain's: an event cannot name its number, its time or the row before it */
      var own = { seq: (a.length ? Number(a[a.length - 1].seq) : base.seq) + 1, t: Date.now(), prev: prev };
      var body = JSON.parse(JSON.stringify(Object.assign({}, own, S && S.mask ? masked(ev || {}, S) : ev || {}, own)));
      delete body.hash; delete body.integrity;
      return auditDigest(JSON.stringify(body)).then(function (hash) {
        body.hash = hash || "UNSEALED";
        body.integrity = hash ? "sha256-chain" : "unsealed-no-webcrypto";
        a.push(body);
        var sv = auditSave(a);
        return sv.ok ? { ok: true, seq: body.seq, sealed: !!hash } : { ok: false, seq: body.seq, sealed: false, error: sv.error };
      });
    });
    auditTail = task.catch(function () { return null; });
    return task;
  }
  function verifyAudit() {
    var a = auditRead(), base = auditBase(), prev = base.hash, i = 0;
    function step() {
      if (i >= a.length) return Promise.resolve({ ok: true, count: a.length, lastHash: prev, from: base.seq + 1, waiting: waiting().length, lost: lostRows() });
      var row = a[i++], hash = row && row.hash, body = Object.assign({}, row);
      delete body.hash; delete body.integrity;
      if (!row || row.seq !== base.seq + i || row.prev !== prev || !hash) return Promise.resolve({ ok: false, index: i - 1, reason: "sequence-or-link", count: a.length });
      if (hash === "UNSEALED") return Promise.resolve({ ok: false, index: i - 1, reason: "unsealed", count: a.length });   /* written where the page had no SHA-256 */
      return auditDigest(JSON.stringify(body)).then(function (actual) {
        if (!actual || actual !== hash) return { ok: false, index: i - 1, reason: "hash-mismatch", count: a.length };
        prev = hash; return step();
      });
    }
    return step();
  }

  W.MeridianFixAudit = {
    record: function (event) { return audit(event); },
    read: function () { return auditRead().slice(); },
    verify: verifyAudit,
    archiveWith: function (run) { runner = typeof run === "function" ? run : null; auditArchive(true); }
  };
})(typeof window !== "undefined" ? window : globalThis);
