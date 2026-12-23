"use strict";
const __K = require(require("path").join(__dirname, "..", "..", "..", "tools", "check", "testkit.js"));
const fs = require("fs"), vm = require("vm"), path = require("path"), crypto = require("crypto");
const source = fs.readFileSync(__K.web("meridian-sandbox.js"), "utf8");
let failures = 0;
function check(ok, name, detail) { console.log((ok ? "ok   " : "FAIL ") + name + (detail ? " | " + detail : "")); if (!ok) failures++; }
function makeWindow(withAudit) {
  const w = { crypto: crypto.webcrypto, TextEncoder, btoa: s => Buffer.from(s, "binary").toString("base64"), atob: s => Buffer.from(s, "base64").toString("binary"), Buffer, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math, Promise, Uint8Array };
  w.window = w; w.globalThis = w;
  if (withAudit) {
    w.auditEvents = [];
    /* the audit chain is fixer/audit's now (it was Diagnose's fix.recordAudit) */
    w.MeridianFixAudit = { record: async e => { w.auditEvents.push(e); return { ok: true, sealed: true }; }, archiveWith() {} };
  }
  vm.runInNewContext(__K.page + "\n" + fs.readFileSync(__K.web("meridian-jobs.js"), "utf8") + "\n" + fs.readFileSync(__K.web("meridian-sandbox-run.js"), "utf8") + "\n" + source, w, { filename: "meridian-sandbox.js" });
  return w;
}
(async () => {
  const noAudit = makeWindow(false);
  const refused = await noAudit.MeridianSandbox.run({ lang: "python", files: [{ path: "main.py", text: "print(1)" }], cmd: "python3 main.py" });
  check(!!refused.error && /audit service is unavailable/.test(refused.error), "Sandbox refuses to execute without the audit service", refused.error);
  const withAudit = makeWindow(true);
  const result = await withAudit.MeridianSandbox.run({ lang: "python", files: [{ path: "main.py", text: "print(1)" }], cmd: "python3 main.py" });
  check(withAudit.auditEvents.some(e => e.kind === "sandbox-start"), "Sandbox start is recorded before execution");
  check(withAudit.auditEvents.some(e => e.kind === "sandbox-finish"), "Sandbox infrastructure failure still closes the audit lifecycle");
  check(!!result.error, "missing Termux runner is returned as a Sandbox error", result.error);
  check(/^[a-f0-9]{64}$/.test(withAudit.auditEvents[0].commandHash), "command fingerprint uses SHA-256");
  console.log(failures ? failures + " failed" : "all passed"); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
