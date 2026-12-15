# Audit progress

Repo: `/workspace/m402`, `kukirin-ui/Meridian-Code`, branch `integration-audited`.
This file is the running register. It is not a claim that the five apps are finished.

## Closed units

- `211a86fd` Core Setup packages: Install starts the real setup job. A running `termuxsetup` step is what the page follows, not a 54-second timer.
- `7eefc729` Search index and the kit download. The index build prints `PROGRESS` as each card is read and fails when the build fails. The kit writes download sizes and `sdkmanager` output while they run. The Android tab shows the last log line.

## This unit — Core actions that did not follow the real job

- `termux:api` was grouped with the Termux app, so the package row had no Install. It is a Termux package. Install starts `setup.run`.
- A model build that is out of date, a model that is not on the phone, and the search index had no action, or only some of them did. Each of those rows now has Run setup, the job that installs them. There is not a second installer.
- Aurora's model download publishes a real fraction (`bytes done / total` in `AuralisModels`). The page read it once, so the percent froze. While a pack is `busy`, the page reads `aurora state` again each second. A missing fraction says "downloading", not 0%.
- A long button (`setup.run`, the check, upkeep, export) cannot be started twice. The note names the phase. The check no longer dumps its whole JSON into that note.

## Tests

- `front/core/test/uefitest.js`: all passed.
- `InventoryTest`: 14 tests, JUnit 4.13.2, OK. Compiled with `javac` from `Inventory`, `Ports` and `kernel/android-json`, run from `update/setup` so the script path and the sample resource resolve. There is no `gradlew` and no `gradle` binary on this machine, so this is not `:update:setup:test`. It is the same test class the Gradle task would run. The Android sources in that module were not on this classpath; they import `android.*` and this machine has no Android SDK.

## Not done

- The rest of Core (Knowledge is still counts, not the tree; Chat, Gaming, Parallel, NullCloud are not page-audited).
- The five unsigned APKs wait until that scope is finished.
