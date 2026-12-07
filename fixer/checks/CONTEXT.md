# Checks

Read-only checks of an investigation and the guard that decides what is read-only.

- Kind: rule · state: built · after: families

## The code

src/main/java/meridian/fixer/checks, tested in src/test/java (CI: gradle test).

- Check (refuses a command that is not read-only; PASS, FAIL or UNKNOWN; UNKNOWN is never proof), ReadOnlyGuard (deny by default).

## Where it was before

- apps/parallel/web/meridian-diag.js (readOnlyCommand, planChecks, judgeChecks, probeScript, parseProbe, applyEvidence)

## Notes

- The old guard let these through: env rm, command rm, sed -i, > file, >> file, xargs, background jobs. Each is a test here and is refused.
