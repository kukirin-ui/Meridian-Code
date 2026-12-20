# Repository engineering instructions

## Who works here

This repository has one owner (Alen) and several engineering agents: Claude, Grok and the OpenAI agent. Claude owns the
system's design and reviews every other agent's commits before the owner builds them.

- Each agent works only on the task it was given (a task file such as GROK-TASKS-1.md or OPENAI-TASKS-2.md) and only on
  the files that task names. Something outside the task is a question in the agent's report, never an edit.
- Do not spawn further agents or bots of your own.
- The owner reviews results, runs device-side commands and supplies test evidence from the phone.
- Work sequentially: inspect the owning source and its callers/contracts, make a bounded change, run the relevant checks, inspect the complete diff, then commit.
- Work only on `integration-audited`, the one branch of this repository. Fetch and rebase before every push; never force-push. Do not create per-agent or per-feature branches.
- Any Meridian part may be the subject of a task (Core, Chat, Parallel, Gaming, NullCloud, Health, Doctor, Mind, Pulse, Deck and every other subsystem); within a task, its named files are the scope.
- Before changing any component, trace its owning source, callers, contracts, dependencies, data flow, and downstream consumers. Preserve explicit interfaces and test cross-component effects; do not make untraced or unrelated edits.
- Do not merge until the relevant local tests, repository checks, and full diff review have passed.
- GitHub Actions availability is not a substitute for local validation. A workflow startup failure caused by unavailable hosted-runner minutes is neither a code-test failure nor a passing test result.
- Do not run APK builds unless the user explicitly requests them. Prefer source checks, JVM tests, and JavaScript tests.
- Do not overwrite or delete branches, files, scripts, or test evidence without first inspecting and preserving unique work.

## Change discipline

A command the owner runs on the phone goes into `tools/commands/commands.json` (then `python3 tools/gen/commands.py`), never
only into a chat or a task file: COMMANDS.md is the one place he finds them, and check.py keeps it current.

A function a user can see gets its line in `tools/capabilities/capabilities.json` (then `python3 tools/gen/capabilities.py`)
in the same commit that adds or changes it: CAPABILITIES.md is the one list of what Meridian can do, and check.py keeps it
current and fails when a line names a station that is missing or not built.

For every defect, record its symptom, root cause, owning files, affected callers and consumers, correction, regression coverage, exact test result, commit, and downstream effects. Distinguish source review from executed tests and device validation.
## Commit authorship

Every commit is authored by the owner: `Alen Požun <kalyx.solutions@proton.me>`. An agent that writes the change adds its own `Co-Authored-By:` line at the end of the commit message (for example `Co-Authored-By: Claude <noreply@anthropic.com>`). Never commit with an agent name as the author.
