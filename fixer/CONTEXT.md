# Fixer

<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->
24 stations: 24 built. Built with no test yet: hitting-sets, struct. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

Finds why something failed and offers fixes, smallest first, the way a technician works: evidence, failure family, read-only checks, ranked causes, a ladder of fixes, and proof before a fix becomes a recipe. A candidate is not a successful fix until the Sandbox verifies it. Nothing runs by itself.

The inventory count is generated from station metadata. "Built" means the station is marked built; it does not mean every integration, platform path, or phone behavior has been audited.

## Methods implemented

- Evidence snapshots preserve what ran, what it printed, how it ended, phone facts, redacted secrets, and missing evidence (evidence).
- Fingerprints group recurring failures using stack frames or normalized error text (fingerprint).
- Kepner-Tregoe-style IS / IS NOT comparisons help investigate failures without a recognized family (isisnot).
- Delta debugging reduces a failing input under a test budget (ddmin).
- Cause ranking removes contradicted candidates, downgrades unsupported HIGH confidence, and limits the displayed list (causes).
- The fix ladder presents actions in order; failed verification returns to diagnosis (ladder).
- Recipe promotion requires measured necessity, negative checks, and the goal remaining done (kernel/proof and recipes).
- Model repair is implemented: it prepares a bounded code slice and constrained reply grammar, samples model proposals, parses edits, and returns candidates. The Sandbox—not the model response—decides whether a candidate works. It does not execute programs (model-repair).

## Safety boundary

Checks are admitted only through the read-only guard. Fixes are presented for review and require the separate execution/approval path. The guard is a command filter, not a general shell sandbox; its allowlist and option rules require adversarial regression tests whenever commands or parsing behavior change.

## Build and verification

    gradle test
    python3 tools/check/check.py

These commands are not equivalent: Gradle runs the configured JVM tests; check.py validates station completeness and generated ordering. A successful syntax check or a passing focused test is not a full app, integration, or device sign-off.
