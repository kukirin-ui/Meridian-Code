# Git branch policy

This repository has one branch: `integration-audited`. It is the default branch and the only branch work is done on (AGENTS.md, CONTRIBUTING.md). There is no basis for treating `main` as the current default.

## Rules

1. Fetch the latest remote refs before starting work, and fetch and rebase before every push.
2. Commit directly on `integration-audited`. Do not create per-agent, per-task or per-feature branches, and do not open pull requests from other branches.
3. Never force-push. Never overwrite or delete the branch.
4. Record the base commit SHA in the task description.
5. Run the relevant local tests and repository checks, and review the complete diff, before committing. Do not infer runtime or device success from static checks.
6. GitHub Actions availability is not a substitute for local validation.

## Useful commands

```sh
# Confirm the current branch and exact baseline
git status --short --branch
git rev-parse HEAD

# Update remote-tracking refs
git fetch origin integration-audited

# Bring in what GitHub has, without rewriting anything already pushed
git pull --rebase origin integration-audited
```
