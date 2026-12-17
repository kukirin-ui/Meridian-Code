# Core workstream — scope and execution record

Date: 2026-12-17
Base: `integration-audited`
Implementation base: `core/work`
Completion branch: `engineering/core-audit-completion`
Scripts branch: `core/scripts`

## Ownership and scope

The user clarified that no other agent is actively working in this repository. ChatGPT is the sole active engineering agent and integrator for this workstream. No prior assignment is treated as active ownership without current evidence.

In scope: the complete Meridian repository and all five applications, including the complete Core app and every capability in its dependency closure. This explicitly includes Gaming, Health, Doctor/diagnostics, Mind, Pulse, Deck, Chat, Parallel, NullCloud, and all shared libraries and services. No subsystem is excluded by a historical agent assignment or former ownership boundary. Work still follows source ownership and requires tracing callers, contracts, dependencies, data flow, and downstream consumers before edits. The Core dependency closure includes:
- `front/core`: Core application, composition root, Android bridge, manifest, WebView page and UI.
- `core/*`: work, settings, secrets, ledger, constitution and reasoner.
- `care/health`, `care/pulse`, health/doctor/diagnostics and maintenance capabilities actually declared in Core's station dependency closure.
- `library/mind` and Core-connected Knowledge Tree / trust interfaces.
- `phone/elevation`, Termux job integration, hardware/device readings, model routing, voice/Aurora, setup, survival and related Core dependencies.
- Deck and other family-app consumers where a Core-owned contract is involved.

Gaming implementation and all other application code are fully in scope. This includes Gaming product features, Health, Doctor/diagnostics, Mind, Pulse, Deck, Chat, Parallel, and NullCloud, as well as shared libraries and services.

No feature or application is excluded by a former agent assignment or historical scope boundary. Before each change, trace its owner, callers, contracts, dependencies, data flow, and downstream consumers; make evidence-based changes and validate cross-component effects.

## Branch policy

- `integration-audited` remains the canonical baseline and merge target.
- `engineering/core-audit-completion` is the single active implementation and integration branch for completing this Core audit, based directly on `core/work`.
- Do not create per-feature or per-agent branches; all follow-up fixes and audit evidence stay on this branch.
- `core/scripts` remains historical script work, not a second active implementation stream.
- No merge until the relevant test suites, repository checks and diff review pass.
- No APK build unless explicitly requested; use source checks and JVM/page tests first.

## Engineering method

For each candidate defect:
1. Identify the owning station and read its CONTEXT, RULES, station.json, implementation and tests.
2. Trace callers, declared Java `after`, web `web_after`, public ports/contracts, data writes and downstream consumers.
3. Reproduce the defect or establish a concrete contract mismatch before editing.
4. Make the smallest owner-local correction and add a regression test.
5. Run focused tests, then relevant repository checks.
6. Record symptom, root cause, changed paths, tests and exact result, commit SHA, and downstream effects.
7. Do not label a source inspection as a test run, or a JVM/page test as Android device acceptance.

## Initial repository evidence

- Baseline is `integration-audited`; work branches were created from it.
- `front/core/station.json` declares the Core app's actual dependency closure. Core is not limited to folders under `core/*`.
- `core/CONTEXT.md` identifies six built stations and the merged historical hub.
- Existing docs identify `core/work` as the long-running job service, `core/secrets` as the encrypted-secret boundary, and `core/ledger` as the append-only trust ledger.
- These descriptions are audit entry points, not proof that the current implementations are defect-free.
- The previous repository status is a dated snapshot. Current test/device status must be established against the exact working SHA.

## Change log

### 2026-12-17 — workstream initialized
- Created `core/work` and `core/scripts` from `integration-audited`.
- No product source files changed in initialization.
- No tests or builds were claimed by this record.

### 2026-12-17 — scope corrected by user
- User clarified no other agent is actively working; ChatGPT is sole active engineer.
- Rescinded prior exclusions for Health, Doctor/diagnostics, Mind, Pulse and Core UI.
- Expanded scope to the complete Meridian repository: all applications, shared capabilities, and cross-app contracts are included, including Gaming, Health, Doctor/diagnostics, Mind, Pulse, and Deck.
- Gaming, Health, Doctor/diagnostics, Mind, Pulse, Deck, Chat, Parallel, and NullCloud are explicitly included; no application or subsystem is excluded from this workstream.
