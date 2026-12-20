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

### 2. minor, source review: two pkg jobs can run at once

- **Where:** `:334`, `installTools`. It checks the internet and Termux, but not whether setup's own job is running.
  The page disables the button while its own `jobBusy` is set, but a setup run started elsewhere (from Health, or
  after a reboot) is not that.
- **What happens:** two `pkg install` at once. The second waits on dpkg's lock, or fails with "Could not get lock", and
  ends as `toolsError` with that text.
- **Suggested direction:** refuse, or queue, while `setupJob` is running, and say so.

### 3. minor, source review: on an old inventory the tools section is simply not there

- **Where:** `front/core/web/core-page.js:916`: `var tools = s.tools || []; if (tools.length) {...}`.
  `InventoryTest` proves that an inventory from an older setup script parses to no tools.
- **What happens:** after the update, until setup runs again and writes a new inventory, the Setup screen shows no
  "The Coder's tools" section and no Install button. Nothing tells the owner why.
- **Suggested direction:** when `tools` is missing (not empty), show the section with one line, "Run setup once to see
  these", or offer the Install anyway (it checks each package itself with `dpkg -s`).

### 4. holds, source review: the Install with Core's internet off

`installTools` answers `{ ok: false, why: "Core's internet is off (Settings › Internet)" }` before anything starts. The
button's handler (`core-page.js:1654`) puts that answer into the note (`said`). Nothing is left half-started:
`toolsRun` is set only after both checks.

### 5. minor, source review: the report's last section can show an older inventory under "NOW"

- **Where:** `SetupReporter.java:115` (`ready`) reads `MeridianSetup.last` (`MeridianSetup.java:55`). It is set whenever
  any run gets an inventory, and never cleared when a new run starts.
- **What happens:** if Termux never answered in this run, but did in an earlier run since Core started, the report says
  "WHAT IS ON THE PHONE NOW" and lists the older inventory. It gives its age ("12 min before this report"), but not that
  it came from another run. Only when Core was restarted does it say "Termux gave no inventory in this run."
- **Suggested direction:** keep the run's start time. When `lastAt` is older, say "Termux did not answer in this run;
  the last inventory, from <time>, said:".

### 6. holds: absent tools never make a phone "not set up"

Proved by `InventoryTest.theCodersToolsAreOptional`: `needs()` has no `tool:` entry, and `ready("4")` is true with
radare2 absent.
