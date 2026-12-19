# Career Library review (GROK-TASKS-7 Step 1)

Branch `feat/career-library-master` (head `d9a249ef`, draft PR #102, 29 files). Reviewed against `integration-audited` at `fbfc35c2`.

## Where

New station `library/career` (station.json, CONTEXT.md, RULES.md, web/meridian-career.js, data/professions/index.json, test/careertest.js, run, check). Hooks in `fixer/flow/web/meridian-diag-fix.js`, `media/stage/web/meridian-media.js`, `voice/aurora/web/meridian-room.js` (regenerated stations list), `front/parallel/web/index.html` + assets.json. Generated docs (INVENTORY, manual.json, library/ORDER).

## Input

A profession package: id, title, version, sources (id, title, url), competencies (id, title, description, level, status, source_ids, prerequisites, evidence). Four starter dossiers in index.json (Android Developer, Web Designer, Software Developer, Media Programmer), 12 competencies, all status `provisional`.

## What happens

- `validate(pkg)` checks shape, unique IDs, resolved prerequisites, no cycles, HTTPS/HTTP URLs, known claim statuses. Returns `{ok, errors}`.
- `recordOf(pkg, competency)` builds a skill record. Trust is SOURCE only when status is verified/corroborated and sources exist; otherwise UNVERIFIED.
- `publish(pkg)` calls `MeridianMind.put` once per competency. Without Mind it returns standalone and does not write.
- `context(query, limit)` queries Mind for skill records and returns the text of those that look like career records.
- Hooks append a "Career Library — … (guidance only)" block to the Fixer's and Media's model prompts after existing knowledge.

## Why it matters

A portable profession catalog that can be validated and exported without Meridian, and optionally published into the existing Mind store. The family already has knowledge cards, Core's Library, and Mind. This does not create a second store.

## Findings

1. **No second store.** It publishes through `MeridianMind.put`. No SQLite, no search index, no trust ledger of its own. Core's Library and Mind remain primary. (source review)

2. **Sources are real.** Starter sources point at kotlinlang.org, developer.android.com, and similar public docs. All 12 competencies are `provisional`. `recordOf` maps provisional/disputed/inferred/outdated/unknown to UNVERIFIED. (source review + careertest.js)

3. **Cannot outrank proven fixes.** The hooks label the text "guidance only" and "source status retained". They append after the Fixer's existing knowledge part and Media's learned cards. No ranking change. A career record is a skill in Mind; it is not a proven fix card. (source review; the effect on model answers is assumed, not measured)

4. **Hooks change prompts, not measured.** Fixer and Media get an extra paragraph. Aurora's room.js change is a regenerated stations list (the station appears in the manual). No measurement of whether the extra text improves or harms the next answer. (source review)

5. **Test proves validation behaviour, not prompt effect.** careertest.js checks missing prerequisite, cycle, bad URL, non-array prerequisites, missing source, and the SOURCE/UNVERIFIED trust mapping. It does not prove that a Fixer or Media prompt changes. (careertest.js)

## Direction

Sound to bring over as a station that validates and optionally publishes. The hooks are small and marked guidance. The unmeasured prompt effect is a question for the owner, not a blocker.

## Questions for the owner

- Do the Fixer and Media hooks stay, or should career text be opt-in?
- Should a career skill record ever be eligible for the same retrieval rank as a proven fix card?
