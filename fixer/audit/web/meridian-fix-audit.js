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
  /* the runner that archives to Termux is handed in by whoever has one (the Sandbox: MeridianFixAudit.archiveWith) */
  var runner = null;
  function auditArchive(rows) {
    try {
      if (!rows.length || typeof runner !== "function") return;
      var b64 = btoa(unescape(encodeURIComponent(rows.map(function (r) { return JSON.stringify(r); }).join("\n") + "\n")));
      runner("mkdir -p $HOME/.meridian/audit && printf %s '" + b64 + "' | base64 -d >> $HOME/.meridian/audit/md-audit-v2.jsonl && echo OK", 30000);
    } catch (e) { }
  }
  /* write the rows, dropping the oldest (to Termux) when the page's storage is full or the list is long */
  function auditSave(a) {
    var keep = a.length > AUDIT_KEEP ? AUDIT_KEEP : a.length, err = "";
    while (keep >= 1) {
      var cut = a.length - keep, gone = a.slice(0, cut), rest = a.slice(cut);
      try {
        if (cut > 0) { var last = gone[gone.length - 1]; localStorage.setItem(AUDIT_BASE, JSON.stringify({ seq: last.seq, hash: String(last.hash || "") })); }
        localStorage.setItem(AUDIT_KEY, JSON.stringify(rest));
        if (cut > 0) auditArchive(gone);
        return { ok: true };
      } catch (e) { err = String(e && e.message || e); keep = Math.floor(keep / 2); }
    }
    return { ok: false, error: err };
  }
  var auditTail = Promise.resolve();
  function audit(ev) {
    var task = auditTail.then(function () {
      var a = auditRead(), base = auditBase(), prev = a.length ? String(a[a.length - 1].hash || "") : base.hash;
      var body = Object.assign({ seq: (a.length ? Number(a[a.length - 1].seq) : base.seq) + 1, t: Date.now(), prev: prev }, ev || {});
      delete body.hash;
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
      if (i >= a.length) return Promise.resolve({ ok: true, count: a.length, lastHash: prev, from: base.seq + 1 });
      var row = a[i++], hash = row && row.hash, body = Object.assign({}, row);
      delete body.hash; delete body.integrity;
      if (!row || row.seq !== base.seq + i || row.prev !== prev || !hash || hash === "UNSEALED") return Promise.resolve({ ok: false, index: i - 1, reason: "sequence-or-link", count: a.length });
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
    archiveWith: function (run) { runner = typeof run === "function" ? run : null; }
  };
})(typeof window !== "undefined" ? window : globalThis);
