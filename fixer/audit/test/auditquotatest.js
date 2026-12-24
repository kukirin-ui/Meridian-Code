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

  /* the audit of 24.12. */
  const wait = () => new Promise((r) => setTimeout(r, 5)), reset = () => { Object.keys(store).forEach((k) => delete store[k]); cap = Infinity; };
  const again = () => { delete require.cache[require.resolve(__K.web("meridian-fix-audit.js"))]; delete globalThis.MeridianFixAudit; require(__K.web("meridian-fix-audit.js")); return globalThis.MeridianFixAudit; };
  reset(); let A = again();
  for (let i = 0; i < 430; i++) await A.record({ kind: "k", n: i });
  ok(JSON.parse(store["md-audit-v2-out"]).length === 30, "with nobody to archive them the rows wait, they are not gone", store["md-audit-v2-out"] && JSON.parse(store["md-audit-v2-out"]).length);
  let said = 0; A.archiveWith(() => { said++; return Promise.resolve(null); }); await wait(); await wait();
  ok(said === 1 && JSON.parse(store["md-audit-v2-out"]).length === 30, "an archive that did not answer keeps them", said);
  let wrote = ""; A.archiveWith((cmd) => { wrote += Buffer.from(/'([^']+)'/.exec(cmd)[1], "base64").toString(); return Promise.resolve({ out: "OK\n", code: 0 }); }); await wait(); await wait();
  ok(wrote.trim().split("\n").length === 30 && JSON.parse(wrote.split("\n")[0]).n === 0 && JSON.parse(store["md-audit-v2-out"]).length === 0, "and they are let go of only when Termux has them", wrote.split("\n").length);
  /* the base must not move when the rows cannot be written */
  reset(); A = again(); for (let i = 0; i < 400; i++) await A.record({ kind: "k", n: i });
  const real = localStorage.setItem; localStorage.setItem = (k, v) => { if (k === "md-audit-v2") { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; } real(k, v); };
  localStorage.removeItem = (k) => { delete store[k]; };
  const no = await A.record({ kind: "k", n: 400 }); localStorage.setItem = real;
  ok(!no.ok && (await A.verify()).ok, "a row that could not be written leaves a chain that still verifies", JSON.stringify(await A.verify()));
  /* the chain's own fields, and a secret in an event */
  reset(); A = again(); await A.record({ kind: "a" }); await A.record({ kind: "b", seq: 9, prev: "x", t: 1, hash: "h", integrity: "z", when: undefined });
  ok((await A.verify()).ok && A.read()[1].seq === 2 && A.read()[1].t > 1, "an event cannot write the chain's own fields", JSON.stringify(A.read()[1]));
  require(__K.web("meridian-secrets.js")); await A.record({ kind: "c", why: "failed with token=supersecret99" });
  ok((await A.verify()).ok && !/supersecret99/.test(store["md-audit-v2"]), "a secret in an event is masked");
  console.log(fails ? fails + " failed" : "all ok"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
