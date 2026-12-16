# Repository status

**Snapshot date:** 2026-12-16  
**Repository:** `kukirin-ui/Meridian-Code`  
**Default branch:** `integration-audited`

This page is the repository-level orientation for the snapshot above. Counts below describe the GitHub state inspected on the snapshot date; they are not live counters.

## GitHub snapshot

| Item | Observed |
|---|---:|
| Remote branches | 37 |
| Pull requests (all states) | 33 |
| Merged pull requests | 31 |
| Closed without merge | 2 |
| Open pull requests | 0 |

The 37 branches include the default branch, heads associated with merged PRs, heads for the two closed-unmerged PRs, and additional audit/engineering branches. A merged PR does **not** imply that its source branch was automatically deleted.

## Branches requiring preservation review

These branches were not treated as safe-to-delete merely because their PRs were closed:

- `audit/documentation-alignment-2026-12-15` — comparison against the default branch reported a divergent history (53 commits ahead, 46 behind). Its work is referenced in the current audit progress, but the ref should be retained until content equivalence and provenance are verified.
- `engineering/meridian-audit-2026-12-16` — divergent history (9 ahead, 19 behind); preserve until its audit report and source changes are reconciled.
- `audit/fix-device-actions-station-docs-20261216` — PR #29 closed without merge; PR #33 is a later integration attempt. Verify the resulting content before deleting the original ref.
- `audit/fix-json-nesting-depth-limit-20261216` — PR #26 closed without merge; PR #32 is a later integration attempt. Verify the resulting content before deleting the original ref.
- `claude/cleanup-ci-mesh-setup-tools` — no commits ahead of the default branch in the comparison performed; candidate for removal after confirming it contains no unpushed local work.

The branch comparison API reports graph and changed-file metadata relative to a merge base. A divergent history is not, by itself, proof that the branch contains unique current files; compare actual tree contents and commit provenance before removing it.

## Canonical documentation

| Purpose | Canonical location |
|---|---|
| Repository entry point | `README.md` |
| Station inventory | `docs/INVENTORY.md` (generated; do not hand-edit) |
| Capability ownership | `docs/OWNERSHIP.md` |
| Dependency and layer rules | `RULES.md`, `docs/JS_COUPLING.md` |
| Current architecture/integration audit | `docs/REPOSITORY_AUDIT.md` |
| Dated Core/integration evidence | `docs/audits/` |
| Historical baseline | `docs/BASELINE.md` |
| Historical handoff | `HANDOFF.md` |
| Historical multi-app audit | `INTEGRATION_AUDIT.md` |
| Detailed audit work log | `docs/audit/PROGRESS.md` |

The baseline, handoff and progress log contain historical context. Preserve them as records; do not use old branch names, paths, counts or CI run IDs in them as current project status.

## Safe cleanup principles

1. The default branch is `integration-audited`; do not assume a branch named `main` exists.
2. Delete local branches separately from remote branches. Local cleanup must never silently delete GitHub branches.
3. Before deleting local branches, create a Git bundle backup of all refs.
4. Prefer deleting branches already merged into `integration-audited` with `git branch -d`.
5. Do not force-delete unmerged branches until their unique commits and file contents have been reviewed.
6. Do not delete the two closed-unmerged PR heads or the divergent audit/engineering branches solely on PR state.
7. Keep the default branch protected by process: task branches, reviewed diffs, required checks and a single controlled integration path.

## Important scope distinction

The generated inventory counts stations/capabilities, not every repository file. A station count must not be presented as a total file count. To measure total tracked files, use Git against the exact commit being audited, for example:

```sh
git ls-tree -r --name-only integration-audited | wc -l
```

Always record the commit SHA alongside an inventory or audit result so later sessions can reproduce the same baseline.
