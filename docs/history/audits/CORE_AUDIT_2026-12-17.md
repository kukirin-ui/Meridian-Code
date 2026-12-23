# Meridian Core source audit — 2026-12-17

Repository: `kukirin-ui/Meridian-Code`
Baseline: `integration-audited`
Implementation base: `core/work`
Implementation branch: `engineering/core-audit-completion`
Audit status: SOURCE REVIEW UPDATED — findings F-001–F-024 recorded; no sign-off until repository tests and Android device validation.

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

### F-006 — Duplicate hard-offline activation finding

Status: superseded by F-017 and F-021.

This was the initial record of the same missing activation path. The source-level implementation is now on `engineering/core-audit-completion`; the completed consent/start/stop/foreground lifecycle is recorded under F-017, and the fail-closed route setup under F-021. No second implementation path is maintained.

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

### F-017 — Hard-offline VPN preference was not connected to the VPN lifecycle

<badge>Source implementation completed in `engineering/core-audit-completion`</badge>

Confirmed source-level gap:
- `Suite.State.netHard` was persisted independently of the actual VPN service. Core exposed only `net.probe`; there was no owner consent, start/stop bridge or service-state publication.
- A stored `net.hard=true` could therefore be mistaken for active enforcement even though no TUN interface existed.

Correction committed on the audit-completion branch:
- Core's Network panel now exposes explicit enable/disable controls and warns that Android permits only one active VPN.
- First enable calls `VpnService.prepare()`; Core starts the service only after Android returns `RESULT_OK`. Denial leaves the setting off.
- `CoreVpn.onStartCommand` independently checks consent before establishing the tunnel.
- The service promotes itself to a persistent foreground notification; Android 14+ declares and uses the eligible `systemExempted` VPN foreground-service type. The manifest opts out of always-on mode because Meridian provides an explicit owner toggle, not an always-on boot contract.
- CoreApp connects `CoreVpn.onChange` to `SettingsApi.setHardOffline`. The setting and family provider now reflect the observed service state, not the requested preference. The public `mind.suite` route rejects direct writes to `net.hard`.
- Explicit stop, `onRevoke`, and service destruction close the TUN descriptor and remove the foreground notification.

**Validation boundary:** source and regression-contract tests are committed but have not run. Android consent, foreground-service eligibility on API 34+, actual TUN establishment, notification behavior, revoke, and route exclusions still require device testing. GitHub Actions run 50152387731 for the branch ended in `startup_failure` with zero jobs; this is not a pass or a test failure.

Platform design was checked against Android's official `VpnService` lifecycle and foreground-service type documentation:
- https://developer.android.com/reference/android/net/VpnService
- https://developer.android.com/develop/connectivity/vpn
- https://developer.android.com/about/versions/14/changes/fgs-types-required

### F-019 — Hard-offline VPN excluded IPv4 local routes but not IPv6 local traffic

<badge>Fixed in `core/work`</badge>

Confirmed:
- The tunnel installed an IPv6 `::/0` route but excluded only IPv4 private/link-local ranges. IPv6 ULA, link-local and multicast traffic could therefore be captured and dropped, breaking local-device communication and discovery when the VPN was active.

Correction committed:
- Added a shared `VpnRoutePolicy` containing IPv4 private/link-local/multicast and IPv6 ULA/link-local/multicast/loopback ranges.
- CoreVpn now applies that list through `Builder.excludeRoute` on Android 13+.
- Added pure tests for all declared ranges.

Validation: source and tests committed; Android VPN routing/device test not executed. The F-017 consent/start/stop path is now implemented on `engineering/core-audit-completion`; device validation remains pending.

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

### F-020 — Typed sysfs operations reported partial failure as success

<badge>Source fix and regression coverage committed in `engineering/core-audit-completion`</badge>

Confirmed defect in `phone/elevation/Ops.java`:
- `sysfs.read` returned exit 0 even when one or more requested paths could not be read.
- `readBack` always returned exit 0, including when the helper could not read the value back or the kernel silently retained a different value.
- `sysfs.writeAll` continued after failed pairs but still returned exit 0 and `NOW=done`.
- `sysfs.restoreAll` checked only the write syscall result, did not verify restored values, and still returned exit 0 and `NOW=done` when a restore failed.

Correction:
- Read operations aggregate a non-zero status if any path fails while retaining the indexed output shape.
- Read-back returns non-zero for inaccessible or mismatched values.
- Write-all and restore-all continue attempting all valid pairs, but report `NOW=partial` and a non-zero exit if any pair cannot be verified; `NOW=done` is reserved for full success.
- Restore-all now reads every restored value back.
- Regression tests cover partial reads, ignored writes, inaccessible read-back, partial write-all and partial restore-all. Existing Gaming and Parallel tests already stop chained actions on non-zero exit or refusal markers.

Validation: test changes are committed but not executed. The branch's GitHub Actions push run ended in `startup_failure` with zero jobs.

### F-021 — Hard-offline VPN could establish with IPv6 routing missing

<badge>Source fix and regression coverage committed in `engineering/core-audit-completion`</badge>

Confirmed fail-open condition in `CoreVpn.open()`:
- IPv4 default routing was mandatory, but IPv6 address/default-route setup was inside a catch-and-continue block.
- If IPv6 setup failed, Core could still establish an IPv4-only TUN. IPv6 internet traffic could then bypass the hard-offline tunnel.
- On Android 13+, local-route exclusion failures were also logged and ignored, allowing a tunnel that no longer met its local-network-preservation contract.

Correction:
- IPv4 and IPv6 address/default-route setup are both mandatory. Any failure aborts establishment and leaves the VPN state off.
- On Android 13+, each declared local-range exclusion is mandatory; a failed exclusion aborts establishment rather than activating a degraded tunnel.
- Added the limited IPv4 broadcast address `255.255.255.255/32` to the local exclusions.
- The outer failure path now logs the reason, closes the descriptor, records inactive state and stops the service.
- Core's source contract test asserts that both IP families are installed before establishment and that route failures cannot be swallowed.

Validation: source changes and tests are committed but not executed. Real-device routing tests remain required on API 33+ and pre-33 devices.

### F-022 — Shared CoreAsync client used unbounded executor queues

<badge>Source fix and regression coverage committed in `engineering/core-audit-completion`</badge>

Confirmed cross-app defect in `bus/link/src/android/java/com/meridian/shell/CoreAsync.java`:
- The shared Elevation client used three `Executors.newSingleThreadExecutor()` lanes for normal operations, live reads and state refresh. Each uses an unbounded pending queue.
- A stalled Core Binder or repeated page calls could accumulate unbounded pending work in each family-app process.
- The JavaScript bridge parsed an unbounded JSON string and accepted unbounded argument arrays/strings before sending them to Core; the native confirmation dialog also accepted unbounded command/title text.
- A failed `WebView.post()` while opening the confirmation dialog could leave its one-shot token held until process teardown.

Correction:
- Reused the existing shared `BoundedCalls.lane` owner rather than creating a second queue utility: normal (16 waiting), live (4 waiting), and state (1 waiting) each have one daemon worker and finite queues.
- All submissions use `BoundedCalls.start`; queue saturation returns a retryable busy response.
- Added bounds for callback ID, operation name, JSON size, argument count/length, confirmation command and title before parse/dispatch/display.
- Failed UI posting releases the one-shot confirmation token; the dialog refuses a destroyed Activity.
- Added `bus/link/test/coreasynccontract-test.js`; existing `BoundedCallsTest` verifies finite queues, rejection, daemon threads and no execution of refused jobs.

Cross-app trace:
- `CoreAsync` is the shared family-app Binder client; `phone/elevation/web/meridian-priv.js` exposes its typed operation API to pages.
- Gaming and Parallel phone-tuning tests assert they send operation names and text arguments, never shell commands; their refusal tests verify that a non-zero result stops subsequent steps.
- Core's Elevation Binder enforces the signature permission, Core UID for raw methods, and typed caller allowlists. No second app-owned privileged runner was added.

Validation: source and tests committed but not executed; the current GitHub Actions runner fails before job creation.

### F-023 — Family page network state ignored the hard-offline VPN

<badge>Source fix and regression coverage committed in `engineering/core-audit-completion`</badge>

Confirmed state inconsistency in the shared `phone/net-switch/web/meridian-net.js`:
- The page state exposed `hard`, but calculated `online` from only the per-app and family master switches.
- When Core's VPN was active, a family page could therefore report `online=true` and allow its fetch/XHR/WebSocket/EventSource/window.open gate to attempt internet requests that Android would then drop.
- The owner-facing reason described only the app/master switch, not the actual hard-offline service.

Correction:
- `online` now requires app switch on, master switch on, and `hard=false`.
- `MeridianOffline(url)` returns a distinct hard-offline reason before any external request; local files and loopback remain allowed.
- Added a functional Node VM regression test that covers active hard-offline state, external request refusal, loopback allowance, and restoration when hard-offline is off.

Validation: test is committed but not executed; it is included in the expanded all-station test command.

### F-024 — JavaScript network gate still blocked local LAN destinations under hard offline

<badge>Source fix and regression coverage committed in `engineering/core-audit-completion`</badge>

Confirmed cross-layer mismatch:
- CoreVpn's Android 13+ route policy excludes local/private IPv4 and IPv6 destinations from the VPN, but `phone/net-switch/web/meridian-net.js` only recognized loopback and app-assets as local.
- The page gate could therefore reject requests to private LAN devices and mDNS names even when the OS VPN had deliberately excluded those routes.

Correction:
- The shared local-host classifier now permits RFC1918 IPv4, IPv4 link-local, multicast, limited broadcast, IPv6 ULA/link-local/multicast/loopback, IPv4-mapped local IPv6, `.local` mDNS names, localhost and Meridian app-assets.
- External destinations remain blocked with the explicit hard-offline reason.
- Added a functional Node VM regression test covering local IPv4, IPv6, mDNS, loopback and public internet behavior.

Compatibility note: Android versions before API 33 still lack the same VPN `excludeRoute` support. The Core UI warns about that platform limitation; the JavaScript gate does not pretend that the OS route is available.

Validation: test is committed but not executed; it is included in the expanded all-station test command.

## Remaining audit work

1. Finish source tracing for every Core dependency declared by `front/core/station.json`, including Health, Pulse, Mind, setup, elevation, voice, mirror, survival, refresh and model routing.
2. Validate the implemented hard-offline consent/foreground-service/start/stop/revoke flow on a real Android device, including API 34+ foreground-service eligibility and route exclusions.
3. Review all cross-app callers and consumers of Core-owned ports, including Deck and Gaming's use of Core contracts.
4. Run focused JVM tests, station JS tests and repository checks from Termux; GitHub Actions currently fails before job creation (`startup_failure`, zero jobs), so no automated pass is recorded. No APK build unless requested.
5. Validate Android signature permissions, service lifecycle, Termux RUN_COMMAND, foreground-service policy, VPN consent/routing, storage, backup/restore and WebView lifecycle on a real device.
6. Do not mark the audit complete until source coverage, regression tests, repository checks and the user's requested test evidence are accounted for.
