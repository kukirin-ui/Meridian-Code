# Branch recovery and integration rules

Old branches are evidence, not integration targets.

## Required branch audit
For every candidate branch, compare it with the exact current integration SHA and record:
- branch head SHA and merge base;
- ahead/behind counts;
- changed paths and commit subjects;
- whether the branch is an ancestor, divergent, or identical;
- whether each unique change is already present in a newer integration commit.

## Safe recovery
- If the branch is an ancestor of integration, mark it already integrated. Never merge it again.
- If the branch is behind but divergent, inspect only its unique commits and file-level changes.
- If a newer branch already reimplemented the work, prefer the newer implementation and record the superseded branch.
- Port missing behavior onto a fresh branch from current integration. Cherry-pick only when commit dependencies and conflicts are understood.
- Never merge a stale branch wholesale merely because it has many commits ahead.
- Never force-push or rewrite integration history as a shortcut.
- Preserve valuable work until its integration or supersession is recorded. Do not delete branches as part of an audit.

## Evidence
The closeout report must list every branch examined and its disposition. "Merged", "already present", "superseded", and "not applicable" must be backed by ancestry or source comparison, not guesses.
