# Checks

Read-only checks of an investigation and the guard that decides what is read-only.

- Kind: rule · state: built · after: families, bus/ports

## The code

src/main/java/meridian/fixer/checks, tested in src/test/java (CI: gradle test).

- Check (refuses a command that is not read-only; PASS, FAIL or UNKNOWN; UNKNOWN is never proof), ReadOnlyGuard (deny by default).

## Where it was before

- apps/parallel/web/meridian-diag.js (readOnlyCommand, planChecks, judgeChecks, probeScript, parseProbe, applyEvidence)

## Notes

- The old guard let these through: env rm, command rm, sed -i, > file, >> file, xargs, background jobs. Each is a test here and is refused.
- ip is restricted to known read-only query objects/actions. ip netns exec could launch an arbitrary program despite the ip command being allowlisted; it is now refused. Awk system() calls with whitespace before the parenthesis and @include were also command-execution paths; both are now refused. GNU sort's --compress-program can invoke an external executable when temporary runs are needed, so that option and explicit temporary-directory options are refused too.
