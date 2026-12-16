# Git branch policy

This repository uses `integration-audited` as its default integration branch (confirmed 2026-12-16). There is no basis for treating `main` as the current default.

## Branch roles

- `integration-audited`: canonical shared baseline and integration target.
- `docs/*`, `audit/*`, `core/*`, `feature/*`, `fix/*`, `engineering/*`: task or investigation branches; each must have a clear scope and owner.
- Pull-request branches: retain until the PR result and all required follow-up integration are verified.

## Required workflow

1. Fetch the latest remote refs before starting work.
2. Record the base commit SHA in the task description.
3. Use a separate branch and working tree for each independent workstream.
4. Assign explicit file/capability ownership; shared contracts have one designated owner.
5. Keep each PR focused and include tests and documentation updates.
6. Review the complete diff against the target branch, not only the PR description.
7. Run relevant checks after integration; do not infer runtime or device success from static checks.
8. Delete the task branch only after the merged result is verified and no unique commits or uncommitted local work remain.

## Cleanup safety

- A merged PR is a useful signal, not sufficient proof that a branch can be deleted.
- A closed PR may have been closed without merge; inspect `merged_at` and compare the actual tree.
- Do not use `git branch -D` as routine cleanup.
- Before bulk local cleanup, create a bundle backup with `git bundle create <backup-file> --all`.
- Local branch deletion does not delete the corresponding branch on GitHub.
- Remote deletion requires a separate, explicit operation and must not be bundled into local cleanup.

## Useful commands

```sh
# Confirm the current branch and exact baseline
git status --short --branch
git rev-parse HEAD

# Update remote-tracking refs
git fetch --all --prune

# List local branches with their upstream and tracking state
git branch -vv

# List branches already merged into the canonical integration branch
git branch --merged integration-audited

# Compare a task branch with the canonical integration branch
git log --oneline --left-right integration-audited...<task-branch>
git diff --stat integration-audited...<task-branch>
```
