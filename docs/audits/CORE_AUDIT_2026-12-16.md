# Meridian Core — documentation and comment audit

**Scope:** the `core/` domain, the Core Android app in `front/core/`, and the Core user manual. This is not an audit of Chat, Gaming, Parallel or NullCloud. Shared dependencies are referenced only where needed to describe Core's contracts. No Rust implementation or Rust documentation was audited or changed.

**Baseline:** branch `integration-audited`, commit `93ec42aff7db179553249c902a1ca5aea510305c`.

## Executive result

The source and station metadata show that the Core area contains six built stations and one merged station. The earlier documentation did not consistently reflect that state. In particular, the area overview still said the stations were not connected, the roadmap reported two stations, the Secrets context still said `planned`, and the Hub migration record also retained planned-state boilerplate. Several station contexts omitted dependencies present in their authoritative `station.json` files.

These were documentation defects, not evidence that the corresponding runtime code was absent. The corrections in this branch make the written descriptions match the current station metadata and source ownership.

## Findings and repairs

| Finding | Evidence | Repair |
|---|---|---|
| Core overview claimed that stations were not connected | `core/CONTEXT.md` versus `core/ORDER` and `front/core/CoreApp.java` | Rewrote the overview around the six built stations and the merged Hub; clarified that `core/` is a domain area, not the complete Android app. |
| Core roadmap said there were two stations | `core/ROADMAP.md` versus the seven entries in `core/ORDER` | Updated it to the current six-built/one-merged inventory and explained the generated ORDER source. |
| Ledger context listed no dependencies | `core/ledger/station.json` declares `library/mind` and `kernel/db` | Rewrote context to describe the actual Ledger/DbRows/Mind database boundary and verification behavior. |
| Reasoner context omitted declared dependencies | `core/reasoner/station.json` | Rewrote context and rules around the solver, Adapter, ReasonApi, shared hitting sets and bandit, and golden compatibility tests. |
| Secrets context said `planned` despite station state `built` | `core/secrets/station.json`, Secrets/SecretStore/SecretScan and generated rules | Rewrote context and rules; clarified encrypted key compatibility, secret scanning and backup allow-list ownership. |
| Work context omitted declared dependencies and blurred job ownership | `core/work/station.json`, WorkJob, WorkRecord and WorkService | Rewrote the context with the full declared dependency list, job kinds, lifecycle and the Android/device verification boundary. |
| Constitution context omitted `kernel/db` | `core/constitution/station.json` and ProofStore | Updated the dependency and implementation description. |
| Settings context did not distinguish `prm.suite` from the small family-preferences provider | Suite and FamilyPrefsShape | Rewrote the contract and separated the two settings channels. |
| Merged Hub retained stale planned-state rules and description | `core/hub/station.json` has `state: merged`, `into: front/core` | Updated Hub's context, rules and station purpose as a migration record, not a runtime service. |
| Core page fallback still said native methods were not wired | `front/core/web/core-page.js` | Corrected the fallback copy: the installed app has the bridge; the stand-in preview does not. |
| Manifest comment incorrectly said OpenPairing was absent | `front/core/src/android/AndroidManifest.xml` declares the activity-alias | Corrected the comment: the alias targets CoreActivity; the per-session install receiver is owned by update/setup. |
| FamilyPrefs comment omitted the VPN-only shared key | `FamilyPrefsShape.KEYS` includes `vpnOnly` | Updated the comment to match the canonical shared-key list. |\n| Previous top-level integration audit could be mistaken for current status | `INTEGRATION_AUDIT.md` describes an earlier `work` branch and a five-app audit | Marked it explicitly historical and pointed to this Core-only report. |
| Core manual described the old ModelGate/3D portal home | Current Core page and `front/core/CONTEXT.md` describe the UEFI-style EZ/Advanced page and shared router | Updated the manual's opening description. |

## Core station state

| Station | State | Current responsibility |
|---|---|---|
| `constitution` | built | Shipped rules, C4/C5 action gate and proof records |
| `ledger` | built | Append-only trust records and chain verification |
| `reasoner` | built | Model-free diagnosis and next-check selection |
| `secrets` | built | Encrypted provider-key storage, secret scanning and backup policy |
| `settings` | built | Shared family settings and validation |
| `work` | built | Long-running jobs and Core-owned runtime work |
| `hub` | merged → `front/core` | Historical migration record; no separate runtime composition root |

## Code-comment review

Reviewed comments and docstrings in the Core domain Java sources, Core's `CoreActivity` and `CoreApp`, Core page scripts and the Android manifest. Three comments/messages were demonstrably stale and corrected:

- The manifest's opening comment incorrectly described the OpenPairing alias as absent.
- The Core page's disconnected-state message suggested the Java methods had not yet been wired.\n- The family-preferences class comment omitted the `vpnOnly` key present in its canonical shape.

Historical references to Clean-Meridian, old serialized formats and compatibility behavior were retained where they explain migration or preserve an existing on-device contract. They are labelled as historical context rather than current ownership. No broad comment rewrite was made where the comment still accurately explains a compatibility constraint.

## Validation boundary

This change updates documentation, metadata descriptions and comments only; it does not change Core runtime algorithms or Android behavior. The following checks are appropriate after the branch is reviewed:

```sh
python3 tools/check/core-docs.py
python3 tools/check/check.py --check
python3 tools/gen/manual.py --check
python3 tools/gen/gensecrets.py --check
python3 tools/gen/genbackup.py --check
node tools/check/pageload.js core --check
```

The audit was performed against repository source and metadata. The scripts above were not executed in the user's Termux environment in this session. No Gradle test, Android SDK/NDK build, APK installation or physical-device test is claimed.
