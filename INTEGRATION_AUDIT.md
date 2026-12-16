# Historical multi-app integration audit — superseded

> Historical record only. This report describes an earlier `work`-branch snapshot and a five-app audit. It is not the current status of `integration-audited`, and it must not be used as the current Core audit. The Core-only documentation and source review is maintained in `docs/audits/CORE_AUDIT_2026-12-16.md`.\n\n## Historical source baseline

- Source archive: `Meridian-Code-work-completed-continuation.zip` supplied/produced in this conversation.
- Branch context from `HANDOFF.md`: `work`, handoff commit `55aafdf`, preceding head `fec7182`.
- Existing C1–C5, watchdog, NEXT3 Tweaks and status strip were preserved.
- This audit is static/build-input verification in a Linux workspace, not a physical Android test.

## What was checked

### Shared frontend and app shell

All four family apps (`chat`, `gaming`, `parallel`, `nullcloud`) compile their app-specific `ShellApp` implementation into the shared `front/shell` `MainActivity`. The shared activity registers `MeridianFamily`, `MeridianCoreLink`, `TermuxBridge`, `CoreAsync`, and `Port`, then attaches the app-specific bridge. Each app has its own `ShellApp` implementation and its own HTML/JS application page.

The shared design layer lives under `front/theme` and is referenced through the apps' `assets.json` mappings. Core is deliberately a separate privileged Android activity (`CoreActivity`) with its own `MeridianCore` bridge and page; it does not use the four-app family `MainActivity`.

The five frontend assembly commands succeeded:
- Chat: 512 assembled web assets.
- Core: 14 assembled web assets.
- Gaming: 30 assembled web assets.
- Parallel: 80 assembled web assets.
- NullCloud: 33 assembled web assets.

`tools/integration_audit.py` verifies assembly, HTML script/style references, JavaScript syntax for referenced scripts, source closure, family `ShellApp` contracts, and Core bridge registration/dispatch coverage.

### Bridge ownership found in source

- Shared family shell: `front/shell/.../MainActivity.java`
- App-specific bridge entrypoints: `ChatShell`, `GamingShell`, `ParallelShell`, `NullShell`
- Core page bridge: `CoreActivity` registers `MeridianCore`; `core-page.js` calls `MeridianCore.call/start`.
- Shared Core link: `CoreLink` in the family shell plus `bus/link`.
- Shared typed ports: `bus/ports` and generated `meridian-bus.js` / Core `PortRules`.
- Termux jobs: `phone/termux-jobs` and Core `WorkService`/Termux completion flow.
- Elevation: `phone/elevation` AIDL service guarded by the signature permission.

These are statically present and source-closure-resolvable. This does not prove a live Binder call, provider transaction, ADB pairing, Termux command, or cross-process port write succeeds on a device.

## Repairs made in this continuation

1. Added `tools/integration_audit.py` as a repeatable static audit for the five app packages.
2. Replaced the five `front/<app>/run` `NOTBUILT` placeholders with a common build entrypoint using `tools/build/build-app.sh`.
3. Replaced the five `front/<app>/check` `NOTBUILT` placeholders with truthful checks:
   - `start`: verifies Android build toolchain inputs.
   - `ready`: verifies Java source closure and assembles the frontend.
   - `alive`: verifies the expected unsigned APK artifact exists.
4. Added `tools/build/app-station.sh` as the single shared lifecycle implementation; app stations contain only thin delegates.
5. Kept non-Core app station state as `planned`: the source and build inputs exist, but no claim is made that their APKs were built and tested here.

## Validation results

Passed:
- `python3 tools/check/check.py --check` — `stations ok`.
- `python3 tools/gen/registry.py --check` — 151 stations.
- `python3 tools/gen/genports.py --check`.
- `python3 tools/gen/gensecrets.py --check`.
- `python3 tools/build/termux_bundle.py --check`.
- `python3 tools/integration_audit.py` — 0 failures, 0 warnings after app lifecycle wrappers were implemented.
- `front/<app>/check ready` for all five apps.
- All 205 repository JavaScript files passed `node --check`.
- All 335 shell scripts/station entrypoints passed `bash -n`.
- Python `compileall` passed for repository Python sources.
- JSON parsing found four intentionally incomplete/empty files under `found/` inventories (`update/setup/found/models.json`, `core/constitution/found/constitution.json`, `library/refresh/found/releases.json`, `library/refresh/found/manual.json`). These are inventory/evidence placeholders, not generated runtime registries. All active generated registries checked above passed.

## What is not verified / still blocks a full product sign-off

- Gradle/JUnit tests were not run: this workspace has no usable Gradle executable or Gradle wrapper.
- Android SDK/NDK build was not run: `ANDROID_JAR`, D8, AAPT2 and the Android NDK are not configured here.
- No unsigned APKs were built in this run.
- No APK signing or installation was performed.
- No real Android WebView lifecycle, renderer crash, permissions, activity result, share intent or system bar behavior was exercised.
- No live Core provider/Binder/Elevation integration was exercised.
- No wireless debugging pairing or post-reboot helper recovery was exercised.
- No Termux package installation, pinned llama.cpp fetch/build, Vulkan/OpenCL loader initialization, or real GPU execution was exercised.
- No model server was started on ports 8080–8085 on a phone; no chat completion, embedding vector, rerank response, or fallback was verified.
- No peer-to-peer connection between two physical devices was tested.
- No physical-device end-to-end pass was performed.

## Exact status

The repository now has a repeatable static integration audit and real app-station build/check entrypoints. The source shows a common family shell and explicit bridge ownership. The static checks pass.

**The whole Meridian product is not yet proven functional.** Product completion still requires Gradle/JUnit, Android SDK/NDK APK builds, and physical-device tests for Core, all four family apps, Termux, elevation, ports, models, GPU libraries and peer mesh. No success is claimed for those device-only stages.

## Run locally

```sh
python3 tools/check/check.py --check
python3 tools/integration_audit.py
front/chat/check ready
front/core/check ready
front/gaming/check ready
front/parallel/check ready
front/nullcloud/check ready

# Build after setting ANDROID_JAR, D8 and AAPT2:
front/chat/run
front/core/run
front/gaming/run
front/parallel/run
front/nullcloud/run
```

For `alive`, the corresponding unsigned APK must already exist in `MERIDIAN_OUT` (default `out/`).
