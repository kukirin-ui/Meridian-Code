# Setup review

An independent review, by a second AI reviewer, of `b9a6b292`, "Setup: the Coder's optional tools, and the report says what is on the
phone". I did not write it; nothing here is fixed by me. Lines are at `b9a6b292`.

Run here:

- `InventoryTest`, through the JVM: OK, 21 tests;
- `node tools/check/test_stations.js update/setup`: 1 file, 0 failed;
- `node tools/check/test_stations.js front/core`: 2 files, 0 failed.

There is no Android or Termux here, so what happens on the phone is source review.

## Findings

### 1. important, source review, FIXED 55b5c724: the tools install pipes `yes` into pkg

- **Where:** `update/setup/src/android/java/com/meridian/core/setup/MeridianSetup.java:345`:
  `yes | pkg install -y binutils radare2 openjdk-21 clang make`.
- **Why it matters:** the owner's standing rule is no `yes |`. `-y` already answers pkg. The pipe also says yes to
  every dpkg config prompt, for example keeping or replacing a changed config file, without anyone seeing it.
- **Note:** `meridian-setup.sh:617-618` already does the same. That is older code, but the same rule applies.
- **Suggested direction:** `pkg install -y` with
  `-o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold` (keep the owner's config files), and no `yes`.

### 2. minor, source review, FIXED 71734023: two pkg jobs can run at once

- **Where:** `:334`, `installTools`. It checks the internet and Termux, but not whether setup's own job is running.
  The page disables the button while its own `jobBusy` is set, but a setup run started elsewhere (from Health, or
  after a reboot) is not that.
- **What happens:** two `pkg install` at once. The second waits on dpkg's lock, or fails with "Could not get lock", and
  ends as `toolsError` with that text.
- **Fix:** all package-management entry points (tools install, full Termux setup, preset install) now route through
  `PackageJobCoordinator`. At most one package job executes; others queue and start only after the active job finishes
  (success or failure). Cancellation of a queued job removes it. UI state (toolsRun, step running) is set only while
  the job is the active one, so two jobs are never shown as executing. Regression: `PackageJobCoordinatorTest`.

### 3. minor, source review, FIXED 71734023: on an old inventory the tools section is simply not there

- **Where:** `front/core/web/core-page.js:916`: `var tools = s.tools || []; if (tools.length) {...}`.
  `InventoryTest` proves that an inventory from an older setup script parses to no tools.
- **What happens:** after the update, until setup runs again and writes a new inventory, the Setup screen shows no
  "The Coder's tools" section and no Install button. Nothing tells the owner why.
- **Fix:** `Inventory` records whether the JSON contained a `tools` key (`toolsChecked`). Legacy inventories (key
  absent) leave `tools` out of the published state. The page now renders the section as "not checked yet" with a clear
  note and a button to check/install. An explicit empty list is shown as "none found". Existing current-format
  inventories are unchanged.

### 5. minor, source review, FIXED 71734023: the report's last section can show an older inventory under "NOW"

- **Where:** `SetupReporter.java:115` (`ready`) reads `MeridianSetup.last` (`MeridianSetup.java:55`). It is set whenever
  any run gets an inventory, and never cleared when a new run starts.
- **What happens:** if Termux never answered in this run, but did in an earlier run since Core started, the report says
  "WHAT IS ON THE PHONE NOW" and lists the older inventory. It gives its age ("12 min before this report"), but not that
  it came from another run. Only when Core was restarted does it say "Termux gave no inventory in this run."
- **Fix:** `ready` now compares `lastAt` to the run's `runStart`. If the inventory is from this run it is labelled as
  such. Otherwise it is explicitly "Termux did not answer in this run; the last known inventory (age) said:". If no
  inventory exists at all, it states that the current state could not be verified. Stale data is never presented as
  current.

### 6. holds: absent tools never make a phone "not set up"

Proved by `InventoryTest.theCodersToolsAreOptional`: `needs()` has no `tool:` entry, and `ready("4")` is true with
radare2 absent.
