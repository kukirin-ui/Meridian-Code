# Audit progress

Repo: `/workspace/m402`, `kukirin-ui/Meridian-Code`, branch `integration-audited`.
This file is the running register. It is not a claim that the five apps are finished.

## Done

### Core Setup packages (previous pass)
A missing package has Install. It starts `setup.run`. While `termuxsetup` is running, missing rows say `installing` and the page follows the real step, not a 54-second timer. `uefitest.js` passed.

### Search index build
The setup script piped `meridian-embedding build` through `grep` and then `|| true`, then always printed `OK index`. Grep holds lines until the pipe ends, so Core saw no card count until the build finished, and a failed build was reported as finished. The script now prints `PROGRESS done total` on each `INDEXED` line and fails the step when the build exits non-zero or the index is not done. Core's follower puts `done / total` on the step line. The Setup page draws a bar only from that ratio. A search or model row that is not ready has Run setup. Boot's own index box already polls the search server every 3 seconds and was left as it is.

Checked: `bash -n` on the setup script; a bash parse of `INDEXED 412 / 3553` → `PROGRESS 412 3553` and a failing producer stays exit 2; `uefitest.js` all passed. `InventoryTest.indexBuildReportsAsItGoesAndCanFail` is in the tree; this machine has no JUnit runner for that module, so the same assertions were run in Python against the script.

### Kit download (Parallel Labs)
`phone-kit-guest.sh` printed nothing during the command-line tools download. `android-sdk.sh` captured all of `sdkmanager` and printed it only after a third failure, so a 2 GB NDK download was a silent wait. The guest script now prints the bytes on disk every 2 seconds (no invented percent; the total is not known up front). `sdkmanager` output is written to the log as it arrives; the licence-refusal check still reads that log. The Android tab shows the last log line as the current step.

Checked: `sh -n` on both scripts; `labstest.js` all passed (with `MERIDIAN_NODE_MODULES`).

## Already on the branch before these passes
- Core Boot Fit is read once per look. `uefitest` still checks one ask when the read fails.
- Parallel Labs wires `MeridianRepro.use(doctorRun())` before the Android tab looks. The kit job can reach Termux only because of that.

## Not done
- The rest of Core's pages, then Chat, Gaming, Parallel and NullCloud.
- Duplicate sweep and the final five unsigned APKs. Those APKs wait until that scope is finished.
- Next unit: Core pages other than Setup and the Boot index box.
