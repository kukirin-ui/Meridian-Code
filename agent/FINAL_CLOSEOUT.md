# Agent final closeout checklist

Before reporting completion, verify all of the following.

- [ ] Work branch starts from the current integration SHA.
- [ ] Requested scope is complete; no required file or behavior is left as a TODO.
- [ ] Old behavior is replaced only where the new path is implemented and tested.
- [ ] Every new public bridge/port call has a matching implementation and contract.
- [ ] Shared functions have an owner and cross-agent handoffs are recorded.
- [ ] Cancellation, retry, pause/resume, destroy, and failure paths are tested where applicable.
- [ ] Station metadata, generated registries, documentation, and tests are aligned.
- [ ] Relevant station tests pass on the current branch.
- [ ] Repository checks and build workflows were run where the environment permits.
- [ ] Unavailable device/build checks are listed as not run, not described as passes.
- [ ] Final diff contains no unrelated changes or accidental deletions.
- [ ] PR description states exact base/head SHAs, tests, evidence, limitations and handoffs.
- [ ] No branch or PR was merged without explicit authorization.

The final report must say one of: **complete**, **complete with named blockers**, or **not complete**. It must not use vague language such as "mostly done".
