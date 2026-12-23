# GROK-F Capabilities Registry Completeness Report

## Step 1 — Release inventory

Status: DONE

Release boundary and evidence:
- 4.0.5 commit: 719c17c (2026-12-20) "4.0.5: Self-Test; 4.0.4's notes list what it really shipped"
- CHANGELOG.md and docs/highlights/4.0.5.md confirm Self-Test as the 4.0.5 user-visible feature.
- Commits since 4.0.4 (git log --since 2026-12-19) include the listed examples and later refinements.

Commit range inspected: 719c17c..e44e91e (and earlier related commits for the examples)

Number of distinct user-visible functions found: 8 (Self-Test already present; 7 new or refined)

Number already correct: 1 (Self-Test)

Number missing: 7

Number inaccurate: 0

Number duplicate: 0

Inventory:

| Function | Station | Introduced in (commit/release) | User-visible evidence | Current registry status | Required action |
|---|---|---|---|---|---|
| Self-Test: Quick and Full | update/setup, phone/elevation, bus/ports, front/shell | 4.0.5 (719c17c, ad43d2a et al.) | docs/highlights/4.0.5.md, CAPABILITIES.md already lists it | CORRECT | none |
| Native confirmations with the 10-minute window | front/shell | b8b1a08 (2026-12-20) | front/shell/CONTEXT.md "The native confirm"; commit message | MISSING | add |
| Parallel run grant | front/shell, fixer/sandbox | b8b1a08 | commit message: one native question grants fixed Sandbox job shapes | MISSING | add |
| Career source trust | library/career | 625cbfb (2026-12-20) | library/career/CONTEXT.md; commit: SOURCE claim needs valid URL, read date, supporting section | MISSING | add |
| Career A/B | tools/bench/coder (owner tool) | c81b52e | commit: --career-context off|on for Coder bench and Autofeed | MISSING (tool, not app UI) | intentionally not added as app capability |
| Coder fix cards | agent/coder | 4390395 | agent/coder/CONTEXT.md Learning section; commit: records the real fix | MISSING | add |
| Media scene cards | media/stage, media/render | 6c804ee | media/stage/CONTEXT.md; commit: stores and teaches the scene JSON that passed | MISSING | add |
| Termux installation hints | update/setup, front/shell | cc1861f | commit: every hint names GitHub or F-Droid | MISSING | add |
| Website script save path | tools/update-website.sh (owner tool) | 18fdab9 | script prints "saved through the API" or "saved through git" | MISSING (owner tool) | intentionally not added as app capability |

## Step 2 — Registry and generated documentation

Status: DONE

Files changed: tools/capabilities/capabilities.json, CAPABILITIES.md

Entries added:
- Native confirmations
- Parallel run grant
- Career source trust
- Coder fix cards
- Media scene cards
- Termux installation hints

Entries corrected: 0

Entries intentionally not added:
- Career A/B: bench/tool flag for comparison runs, not a user-visible app function.
- Website script save path: owner release script diagnostic, not an in-app capability.

Generator command: python3 tools/gen/capabilities.py
Exact generator output: wrote CAPABILITIES.md

JSON/registry validation: python3 tools/gen/capabilities.py --check → capabilities ok (stations exist and are built)

Diff/scope verification: only tools/capabilities/capabilities.json and CAPABILITIES.md (root) changed for this step.

## Step 3 — Completeness enforcement

Status: PARTIAL

Check added or reason not added:
No deterministic check was added. Station CONTEXT.md files describe user-visible behavior in free-form prose under headings (e.g. "## The native confirm", "## Learning"). There is no structured declaration of "user-visible functions" that maps reliably to capabilities.json entries without keyword heuristics.

Mapping strategy: none added (would be brittle).

Positive test and exact output: N/A
Negative test and exact output: N/A
False-positive assessment: a keyword scanner would generate false alarms on existing prose and internal notes.

Smallest future convention that would make enforcement reliable:
Add an optional "capabilities" array (or "user_visible" list) to station.json, or a machine-readable "### User-visible" section in CONTEXT.md with one line per function that must appear in the registry. check.py or tools/gen/capabilities.py could then fail when a listed function lacks a matching registry entry.

Existing valid repository state passes the current checks (stations ok).

## Owner verification
None required beyond confirming the six new one-sentence descriptions match product intent for the user-facing wording. The registry JSON validates and the generator is reproducible.

## Push verification
Pending push. Local check: python3 tools/check/check.py --check → stations ok
