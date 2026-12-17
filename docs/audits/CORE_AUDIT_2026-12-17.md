# Meridian Core source audit — 2026-12-17

Repository: `kukirin-ui/Meridian-Code`
Baseline: `integration-audited`
Implementation branch: `core/work`
Audit status: OPEN — source pass in progress; no sign-off.

## Coverage in this pass

- Core domain architecture, ownership, station order and declared app dependency closure.
- `front/core` manifest, CoreApp composition root, CoreActivity bridge and Core page assets.
- Work service, Termux stream, WorkRecord, WorkJob, GameWatch and supporting Android helpers.
- Core settings, shared suite settings and their page/service integration.
- Mind API read/write dispatch and the Mind database ownership boundary.
- Trust Ledger, encrypted secret storage and secret scanning.
- Health SelfCheck and Pulse contracts/tests at source level.
- Core hard-offline/VPN declaration and visible UI wiring.

This is a remote GitHub source review. No Gradle/JUnit, Node station tests, repository checker, Android build, or physical-device test was executed. GitHub Actions for the branch currently ends in `startup_failure` before a job is created; that is neither a test failure nor a pass.

## Findings

### F-001 — WorkService sender identity and permission boundary

Status: REVIEWED; no exploit confirmed.

- Core's manifest declares the WorkService exported but requires `com.meridian.permission.CORE`, declared with `protectionLevel="signature"`.
- Family app manifests request the same signature permission.
- The shared `bus/link` Work bridge derives its app name from the installed package and attaches a `who` PendingIntent created by that package with `FLAG_IMMUTABLE`.
- WorkService derives the sender from the PendingIntent creator package and corrects a mismatched `app` extra when identifiable. If the PendingIntent cannot be created or inspected, it falls back to the caller's `app` extra with `verified=false`.

Assessment: an unrelated unsigned app cannot start the exported service because of the signature permission. A signed family app could misattribute a non-routed job if it bypassed the shared bridge and forged the `app` extra, but no such caller was found in the shared bridge. No permission or compatibility change is justified without device validation.

### F-002 — WorkRecord output bound and surrogate handling

Status: reviewed; no defect confirmed.

- `WorkRecord.append` / `json` bound output length and avoid splitting valid surrogate pairs at the truncation boundary.
- Existing `WorkRecordTest` covers both trailing high-surrogate and pair-boundary cases.

### F-003 — Termux stream cancellation race

<badge>Fixed in `core/work`</badge>

Confirmed defect:
- Cancellation previously depended on a PID already being present in `TermuxRunner.PIDS`.
- If cancellation arrived before Termux emitted its PID line, the request was lost; the later PID callback registered the process as active.
- A cancel received before the worker entered the streaming path could still launch the script.

Correction committed:
- Added pure-Java `TermuxCancellation` to track active job lifecycle and pending cancellation independently of PID arrival.
- WorkService begin/end, shutdown cleanup and asynchronous Termux completion now close the cancellation lifecycle.
- WorkService.cancel records cancellation before attempting PID termination.
- TermuxRunner checks cancellation before launch and after channel setup, and its PID callback immediately terminates a process when cancellation arrived first.
- A cancelled stream reports `cancelled` rather than a handshake timeout.
- Added `TermuxCancellationTest`; extended `workservicetest.js`; updated Work CONTEXT/RULES.

Validation: code and tests are committed; tests have not been executed. Termux/Android runtime behavior remains unverified.

### F-004 — Trust Ledger chain and persistence

Status: reviewed; no defect confirmed in this pass.

- Ledger append canonicalizes/truncates fields before hashing.
- Compatibility metadata distinguishes historical shortened records from later mutation.
- `DbRows` uses parameterized SQL for values and ordered sequence reads.
- `LedgerApi` serializes writes through the Mind database writer.
- Existing tests cover canonical escaping, full/incremental verification, legacy compatibility and SQLite mutation detection.

### F-005 — Secret scan and encrypted key slots

Status: reviewed; no defect confirmed in this pass.

- Secret rules are generated from `core/secrets/conf/secret-rules.json`.
- Scan results expose rule names and counts, not secret values.
- JSON scanning visits string values and intentionally excludes property names.
- Secret storage uses AES/GCM and preserves the documented legacy preferences/blob format.
- Existing tests cover synthetic secret types, masking, nested JSON values, blob round-trip, slots and provider validation.

### F-006 — Core hard-offline switch has no activation path

Status: OPEN — functional contract gap.

Evidence:
- `Suite.State` stores `net.hard`, and `Suite.change` permits changing it only for caller `core`.
- CoreVpn is declared in the manifest and implements `start` / `stop`, but the inspected CoreApp and CoreActivity do not call either method. The only CoreActivity use is `CoreVpn.probe()`.
- Core's UEFI Network panel only runs `net.probe`; the inspected `core-page.js` contains no hard-offline control or `mind.suite` call.
- No inspected source calls `VpnService.prepare()` to request Android's initial VPN consent.

Impact: the setting can be represented in the model, but the inspected Core UI/service path does not activate the documented Android VPN tunnel. Do not silently start a VPN. The missing path needs an owner-visible control, explicit Android consent, start/stop reconciliation, and device tests. No automatic VPN activation was added.

### F-007 — Suite switch parser treated malformed values as enabled

<badge>Fixed in `core/work`</badge>

Confirmed defect: helper/network values other than Boolean `false` were treated as `true`; strings such as `"false"` and JSON `null` could silently enable a switch.

Correction committed:
- Helper and network switches now require actual Boolean values.
- Malformed values return validation errors and are not applied.
- `SuiteTest.anAppsChange` covers string and null values and checks the original enabled state remains unchanged.

Validation: regression tests are committed but have not been executed.

### F-008 — Survival Mode blocked Mind reads as though they were writes

<badge>Fixed in `core/work`</badge>

Confirmed defect:
- `MindApi.handle` previously called `writeGate` before resolving whether a method was read-only.
- The Survival gate refuses every app request in `RECOVERY` and only permits small requests in `STORAGE_CRITICAL`.
- Consequently read-only calls such as `mind.query`, `mind.stats`, `mind.cards`, `mind.trust` and the Reasoner solve operation could be blocked during recovery, despite the contract saying Survival Mode gates writes.

Correction committed:
- MindApi now explicitly tracks registered write methods. Database-writing registrations are marked automatically; non-database writes use `addWrite`.
- Read-only registrations bypass the write gate.
- `mind.suite` is registered as a non-database write.
- `mind.reason` solve remains readable; its `learn` operation invokes the write gate before recording outcomes.
- Added `MindApiGateTest` for read-only methods, database/preference writes and replacing a write registration with a read registration.

Call-site trace:
- `mind.put`, `mind.outcome`, `mind.episode`, `mind.proof` and `mind.verify` declare their owning database and remain gated.
- `mind.episodes`, `mind.trust`, `mind.query`, `mind.stats` and `mind.cards` are read paths.
- `mind.suite` mutates shared preferences and is explicitly gated.
- `mind.reason` gates only `op=learn`; `op=solve` is read-only.
- The fix library's separate `lib.put` route already invokes `MindApi.writeGate` and writes through the fixes database.

Validation: source changes and regression test are committed; tests have not been executed.

### F-009 — Proof verification used the wrong database writer; suspension verdict mislabelled

<badge>Fixed in `core/work`</badge>

Confirmed defects:
- `ConstitutionApi.proofs()` stores both proposals and verification rows in `Split.LEDGER`, but `mind.verify` was registered as a `Split.KNOWLEDGE` writer. That meant its read/modify/write sequence was not protected by the owning database's writer lock.
- `ProofStore.propose` labelled a suspended action as a `proposal` whenever proof fields were also missing. C5 suspension is an unconditional refusal; only a C4 incomplete proof is a proposal.

Correction committed:
- `mind.verify` now registers against `Split.LEDGER`, matching the actual ProofStore.
- Decision classification now returns `proposal` only for C4 missing proof; C5 always returns `refused`.
- Added ConstitutionTest assertions for incomplete proof under suspension and a source contract ensuring proposal and verification use the same ledger writer.

Validation: changes and regression tests committed; not executed.

### F-010 — Compound Mind and suite writes needed serialization

<badge>Fixed in `core/work`</badge>

Confirmed concurrency gaps:
- `mind.reason` `op=learn` writes multiple outcomes to the Knowledge database but was registered as a mixed read/learn operation. It therefore needed an explicit Knowledge writer around the learning branch, while keeping `op=solve` read-only.
- `mind.suite` performs a read/modify/write of shared settings. Concurrent app requests could each read the same old settings and overwrite the other's change.

Correction committed:
- Reasoner learning now runs under the Knowledge database writer and rechecks the Survival gate while holding it.
- Suite read/modify/publish now runs under a class-level serialization lock and rechecks the gate inside that lock.
- Core database write handlers now recheck Survival after acquiring their owner database writer; read-only Mind handlers remain ungated.

Validation: source changes committed; no concurrent/device test executed.

### F-012 — Leaving an unresolved health finding was mistaken for a successful repair

<badge>Fixed in `core/work`</badge>

Confirmed defect:
- `Maintenance.state` automatically changed an `UNRESOLVED` repair record to `PASS` when its finding was no longer in the active `items` list.
- The owner's `Leave it` action moves a still-existing finding from `items` into the separate `left` list for a day. The old check ignored `left`, so hiding a finding could falsely certify a repair as successful.

Correction committed:
- Added `RepairConfirmation.shouldConfirm`; Maintenance now treats both active and deferred findings as still present.
- Added tests for active, deferred, absent and already-resolved findings.

Validation: source and tests committed; not executed.

### F-013 — Partial Core knowledge refresh was recorded as complete

<badge>Fixed in `core/work`</badge>

Confirmed defect:
- `Refresh.run` logged failed Mind card writes but still advanced the stored Core version and returned `ok=true`. The next Core start therefore skipped the failed refresh.
- Failed retirements were not retained in the tracked ID set, so a failed removal could be lost permanently.
- A source card rejected for containing a secret could also lose tracking for an older safe card with the same stable ID.

Correction committed:
- Track failed puts and retirements; preserve IDs whose retirement failed.
- If any required operation fails, set the stored version sentinel to `-1` so the next Core start retries.
- Keep an older safe card's ID tracked when its updated source is refused by the secret scanner.
- Return `ok=false` and report `partial; retry next Core start` in the Trust Ledger and Pulse.

Validation: source changes committed. Existing `RefreshCardsTest` verifies that the `-1` version is due for retry; no Android Refresh.run integration test has been executed.

### F-011 — Survival storage threshold counted characters, not UTF-8 bytes

<badge>Fixed in `core/work`</badge>

Confirmed defect:
- Survival's storage-critical policy is expressed in bytes, but Mind/Reasoner/Lib callers passed Java string `length()` (UTF-16 code units). Multibyte text could therefore exceed the 16 KiB byte limit while appearing smaller to the gate.

Correction committed:
- Added `MindApi.utf8Length` and changed the Mind handler, Reasoner learning and fix-library write path to pass UTF-8 byte counts.
- The gate is rechecked at the actual write boundary.
- Added UTF-8 length regression cases for two-byte and four-byte characters.

Validation: source changes and tests committed; not executed.

### F-014 — Privileged elevation Binder exposed raw controls to every family app

<badge>Fixed in `core/work`</badge>

Confirmed authority gap:
- All Meridian family apps request the signature-protected ELEVATION permission.
- The AIDL service exposed raw `forceStop`, `dumpsys`, `setGameMode`, `settingsPut` and `setPriority` methods to every holder without a Core-UID check. These methods bypass the typed `runOp` allowlist.
- The shared `CoreAsync` client exposes only typed `op` and native-dialog `confirmRun`; no in-repository family caller uses the raw methods.
- `Ops.kernel` accepted sysfs operations and `vm.dropCaches` without receiving or checking the originating package, despite `runOp` knowing it.

Correction committed:
- Raw Binder controls now require the Core UID; family apps receive a refusal and must use typed operations or the native one-shot confirmation dialog.
- `Ops.kernel` now receives the verified caller package. Sysfs read/write/restore and VM cache dropping are limited to Core, Gaming and Parallel. The Gaming owner key is the manifest's actual package `com.meridian.shell.gaming` (not the older test label `com.meridian.gaming`).
- Added `ElevationPolicyTest` and caller-restriction cases in `OpsTest`.

Validation: source and tests committed; no Binder/device integration test executed. Existing family manifests and the shared `CoreAsync` client were traced; no in-repository direct raw-method caller was found.

### F-015 — Typed elevation operations and script catalog lacked caller scoping

<badge>Fixed in `core/work`</badge>

Confirmed authority gaps:
- `Ops.command` knew the verified caller package but the `Scripts.command` fallback discarded it. Thus any family app holding the signature permission could invoke Gaming's isolate/recording/game/display scripts or Parallel's doctor/app-stop scripts.
- `pm.install` and `logs.collect` were available to any family caller.
- The initial F-014 sysfs/cache allowlist omitted Parallel even though its phone tuning page uses those operations.

Correction committed:
- `Scripts.command(op,args,caller)` now enforces a default-deny owner map: tuning is Gaming/Parallel; isolate, recording, app lifecycle, game, graphics and SurfaceFlinger scripts are Gaming; doctor, app-stop, package-install and log collection are Parallel; Core retains its owner authority. Read-only GPU info remains available to the family.
- `pm.install` and `logs.collect` are Core/Parallel only.
- Sysfs and VM cache controls are Core/Gaming/Parallel, matching the traced Gaming and Parallel phone-tuning callers.
- Added OpsTest cases for cross-app denial and allowed owner paths.

Validation: source and tests committed; no Gradle tests or Android Binder integration test executed.

### F-016 — Secret scan silently skipped JSON values beyond its depth/size budget

<badge>Fixed in `core/work`</badge>

Confirmed security gap:
- `SecretScan.scanValues` previously stopped traversing after depth 6 or when accumulated text exceeded 40,000 characters, then returned only matches from the partial text.
- A secret placed in a deeper object or a later value could therefore be omitted while the scan returned an empty list, allowing a write boundary to treat incomplete inspection as clean.

Correction committed:
- Recursive collection now tracks whether the depth/size limit was reached.
- Any incomplete traversal adds `scan-incomplete x1` to the scan result. Callers treat any non-empty result as refusal, so this is fail-closed.
- Added regression tests for deeply nested and oversized JSON values.

Validation: source and tests committed; not executed.

### F-017 — Hard-offline VPN preference is not connected to the VPN lifecycle

<badge color="warning">Open integration gap</badge>

Confirmed:
- `Suite.State` reads/writes `net.hard`, but `SettingsApi` does not start/stop `CoreVpn` when it changes.
- `CoreActivity` exposes `net.probe` only; no `VpnService.prepare` consent flow or `CoreVpn.start/stop` route exists in the Core composition.
- The `CoreVpn` implementation itself establishes IPv4 and IPv6 default routes and drops packets, but its `start()` contract explicitly assumes the owner has already granted Android VPN consent.
- Therefore a persisted `net.hard=true` value is not proof that hard offline is running.

Status: OPEN. I did not silently wire a background VPN start without the required Android consent UX and revoke/state reconciliation. This needs a Core UI action, `VpnService.prepare` result handling, persisted-state reconciliation and Android device validation.

### F-019 — Hard-offline VPN excluded IPv4 local routes but not IPv6 local traffic

<badge>Fixed in `core/work`</badge>

Confirmed:
- The tunnel installed an IPv6 `::/0` route but excluded only IPv4 private/link-local ranges. IPv6 ULA, link-local and multicast traffic could therefore be captured and dropped, breaking local-device communication and discovery when the VPN was active.

Correction committed:
- Added a shared `VpnRoutePolicy` containing IPv4 private/link-local/multicast and IPv6 ULA/link-local/multicast/loopback ranges.
- CoreVpn now applies that list through `Builder.excludeRoute` on Android 13+.
- Added pure tests for all declared ranges.

Validation: source and tests committed; Android VPN routing/device test not executed. The separate F-017 consent/start/stop integration gap remains open.

### F-018 — Family master network switch failed open when Core could not answer

<badge>Fixed in `core/work`</badge>

Confirmed defect:
- `Net.masterOn` initialized to `true` and retained that value when Core's provider returned no data, malformed JSON, or threw. Thus an installed Core with its family master switch disabled could become unreachable and the family apps would permit internet access.
- `Net.state()` also returned an all-online JSON fallback on error.

Correction committed:
- Detect whether `com.meridian.core` is installed (all four family manifests declare it in `queries`).
- If Core is installed but the setting cannot be read or is not a Boolean, default the master gate to off. Only an absent Core defaults to on.
- The state endpoint now reports the actual app/master fallback rather than hardcoding online.
- Added pure policy tests for absent Core, missing setting and explicit true/false.

Validation: source and tests committed; Android provider integration test not executed.

## Remaining audit work

1. Finish source tracing for every Core dependency declared by `front/core/station.json`, including Health, Pulse, Mind, setup, elevation, voice, mirror, survival, refresh and model routing.
2. Finish the hard-offline owner-consent flow or formally scope it out with an explicit product decision.
3. Review all cross-app callers and consumers of Core-owned ports, including Deck and Gaming's use of Core contracts.
4. Run focused JVM tests, station JS tests and repository checks from Termux; no APK build unless requested.
5. Validate Android signature permissions, service lifecycle, Termux RUN_COMMAND, foreground-service policy, VPN consent/routing, storage, backup/restore and WebView lifecycle on a real device.
6. Do not mark the audit complete until source coverage, regression tests, repository checks and the user's requested test evidence are accounted for.
