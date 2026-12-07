// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 509-514 (auditDigest)
  function auditDigest(s) {
    if (W.crypto && W.crypto.subtle && W.TextEncoder) return W.crypto.subtle.digest("SHA-256", new W.TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    });
    return Promise.resolve("");
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 515-517 (auditRead)
  function auditRead() {
    try { var a = JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 522-522 (auditBase)
  function auditBase() { try { var b = JSON.parse(localStorage.getItem(AUDIT_BASE) || "null"); return b && b.seq >= 0 && b.hash ? b : { seq: 0, hash: "GENESIS" }; } catch (e) { return { seq: 0, hash: "GENESIS" }; } }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 523-529 (auditArchive)
  function auditArchive(rows) {
    try {
      var SB = W.MeridianSandbox; if (!rows.length || !SB || typeof SB.job !== "function") return;
      var b64 = btoa(unescape(encodeURIComponent(rows.map(function (r) { return JSON.stringify(r); }).join("\n") + "\n")));
      SB.job("mkdir -p $HOME/.meridian/audit && printf %s '" + b64 + "' | base64 -d >> $HOME/.meridian/audit/md-audit-v2.jsonl && echo OK", 30000);
    } catch (e) { }
  }

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 530-543 (auditSave)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 545-560 (audit)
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

// found: clean-meridian@499baaa apps/parallel/web/meridian-diag-fix.js lines 561-574 (verifyAudit)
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
