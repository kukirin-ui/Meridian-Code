# Fix audit

Every fix attempt kept with its evidence, so a replay shows what was tried and why.

- Kind: store · state: built · after: - · web after: kernel/page

## What the old code does

- Recognized in Parallel's fix step (a hash chain over attempts).

## Where it was before

- apps/parallel/web/meridian-diag-fix.js (auditDigest, auditRead, auditBase, auditArchive, auditSave, audit, verifyAudit)

## Files

Every fix attempt kept with its evidence in a tamper-evident chain (MeridianFixAudit: record, read, verify; the oldest rows go to Termux through the Sandbox's runner). Taken out of Diagnose's fix step unchanged.

- `web/meridian-fix-audit.js`
