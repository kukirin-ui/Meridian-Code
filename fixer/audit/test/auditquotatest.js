/* 3.0.32 Parallel's audit chain (meridian-diag-fix.js) no longer stops the Sandbox when the page's storage is full: it keeps
   the newest rows, the base keeps the chain verifiable, the rows that leave go to Termux, tampering is still found.
   node tests/auditquotatest.js */
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
"use strict";
const path = require("path"), WEB = path.join(__dirname, "../apps/parallel/web/");
globalThis.window = globalThis;
const store = {}; let cap = Infinity;
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { if (String(v).length > cap) { const e = new Error("Failed to execute 'setItem' on 'Storage': Setting the value of '" + k + "' exceeded the quota."); e.name = "QuotaExceededError"; throw e; } store[k] = String(v); } };
const jobs = []; globalThis.MeridianSandbox = { job: (cmd) => { jobs.push(cmd); return Promise.resolve({ out: "OK", code: 0 }); } };
["meridian-fix-audit.js", "meridian-diag.js", "meridian-struct.js", "meridian-repair.js", "meridian-diag-fix.js"].forEach(f => require(__K.web(f)));
/* the audit chain is fixer/audit's now (Diagnose's fix.recordAudit, audit and verifyAudit before) */
const AUDIT = globalThis.MeridianFixAudit;
/* the Sandbox hands the audit its Termux runner (meridian-sandbox.js: archiveWith); here the stand-in runner */
AUDIT.archiveWith(globalThis.MeridianSandbox.job);
const D = globalThis.MeridianDiag;
let fails = 0; const ok = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (x ? "  | " + x : "")); if (!c) fails++; };
(async () => {
  for (let i = 0; i < 450; i++) await AUDIT.record({ kind: "sandbox-start", runId: "r" + i, language: "c", fileCount: 3, lines: 100, commandHash: "h" + i });
  const rows = AUDIT.read(), v = await AUDIT.verify();
  ok(rows.length === 400 && rows[rows.length - 1].seq === 450, "the page keeps the newest 400 rows, numbering goes on", rows.length + " rows, last " + rows[rows.length - 1].seq);
  ok(v.ok && v.from === 51, "the chain still verifies from the base", JSON.stringify(v));
  ok(jobs.length > 0 && /md-audit-v2\.jsonl/.test(jobs[0]), "the rows that left went to Termux");
  cap = 20000;   /* the storage is now nearly full */
  const r = await AUDIT.record({ kind: "sandbox-start", runId: "full", language: "js", fileCount: 3, lines: 100, commandHash: "x" });
  const v2 = await AUDIT.verify();
  ok(r.ok && AUDIT.read().length < 400 && v2.ok, "a full storage drops older rows instead of refusing the run", JSON.stringify({ ok: r.ok, n: AUDIT.read().length, v: v2.ok, err: r.error }));
  const t = AUDIT.read().slice(); t[0] = Object.assign({}, t[0], { language: "tampered" }); store["md-audit-v2"] = JSON.stringify(t);
  ok(!(await AUDIT.verify()).ok, "a changed row is still found");
  console.log(fails ? fails + " failed" : "all ok"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
