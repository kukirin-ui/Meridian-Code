# Agent PR contract

Every agent must deliver a complete, reviewable vertical slice. A PR is not a progress marker.

## Before editing
1. Read the current `integration-audited` head and the station's `CONTEXT.md`, `RULES.md`, `station.json`, and tests.
2. Create a fresh task branch from the exact current integration head. Record the base SHA in the handoff.
3. Check open PRs and existing ownership before changing shared code.
4. Write down the task's required behaviors, files, tests, and dependencies before implementation.

## While editing
- Finish the assigned behavior end-to-end: specification, implementation, tests, docs, registry/generated files where required.
- Do not copy an old branch or archive over current source. Port only changes proven to be missing.
- Do not reformat or rewrite unrelated files. Do not silently remove behavior to make tests pass.
- A shared function has one owner. If another station needs it, use the declared port or record a precise handoff.
- Keep Android bridge names, station contracts, port schemas, permissions, and frontend calls synchronized.
- Replace obsolete implementations only after the new implementation and its regression test are present.
- Do not claim device behavior from static inspection.

## Before opening a PR
- Rebase/refresh against the latest integration head and resolve conflicts intentionally.
- Run every relevant station test and all repository consistency checks available.
- Inspect the final diff for unrelated files, generated drift, missing tests, and accidental deletion.
- Record exact commands, exit codes, test counts, skipped checks, and unavailable hardware/toolchain requirements.
- Search for every caller of changed shared methods and verify compatibility.
- Include a file-by-file summary, risks, shared-function handoffs, and a rollback note.

## PR acceptance
A PR is complete only when its requested behavior is implemented, regression-tested, documented, and its checks are green or every remaining blocker is explicitly evidenced. Do not open a draft or partial PR and describe it as complete. Do not merge your own PR unless the task explicitly authorizes that action.
