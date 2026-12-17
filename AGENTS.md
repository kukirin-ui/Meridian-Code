# Repository engineering instructions

## Single-operator workflow

This repository is being maintained in this workstream by exactly one human operator and one ChatGPT engineering assistant.

- Do not spawn, assign, invoke, or depend on additional AI agents, subagents, bots, or parallel engineering workers.
- Do not split implementation, review, testing, documentation, or integration into agent-owned tasks.
- The ChatGPT assistant is the sole active engineering executor and integrator; the user reviews results, runs device-side commands when needed, and supplies test evidence.
- Work sequentially: inspect the owning source and its callers/contracts, make a bounded change, run the relevant checks, inspect the complete diff, then commit.
- Keep one active implementation branch for this workstream: `engineering/core-audit-completion`. Do not create per-agent or per-feature branches.
- Preserve the canonical base and merge target `integration-audited`.
- Do not merge until the relevant local tests, repository checks, and full diff review have passed.
- GitHub Actions availability is not a substitute for local validation. A workflow startup failure caused by unavailable hosted-runner minutes is neither a code-test failure nor a passing test result.
- Do not run APK builds unless the user explicitly requests them. Prefer source checks, JVM tests, and JavaScript tests.
- Do not modify unrelated Gaming product code. Core-owned contracts consumed by Gaming may be changed only after tracing their callers and consumers.
- Do not overwrite or delete branches, files, scripts, or test evidence without first inspecting and preserving unique work.

## Change discipline

For every defect, record its symptom, root cause, owning files, affected callers and consumers, correction, regression coverage, exact test result, commit, and downstream effects. Distinguish source review from executed tests and device validation.