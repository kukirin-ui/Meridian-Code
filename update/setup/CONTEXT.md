# Setup

- Kind: service · state: built · after: voice/aurora, lang/translate, core/settings, core/work, bus/ports, care/pulse, update/release, phone/elevation, core/ledger, core/secrets, hardware/memory-guard · web after: kernel/clock, kernel/page

src/android: Update (window.MeridianUpdate), moved unchanged from the old shared Java.


## The seal

Meridian's own files in Termux (`engine/`, `bin/`, `repo/`, each port's `bin/` and `lib/`) are changed by `meridian-setup.sh` alone. At its
end it makes them read-only and writes `~/.meridian/seal`, their SHA-256 list; the list's own SHA-256 (the `SEAL` line) is kept in Core,
outside Termux. The daily care (`care/maintenance`, task `seal`) and Setup's look compare; what does not match is installed again from
Core's bundle and the checked packages. Presets, models, the index and logs are the owner's and are never sealed. A lock lets one setup run
at a time, and every file is replaced in one step. What it cannot do: stop a program that already runs as Termux from changing a file at
this moment; it is seen at the next look. Checked by `test/sealtest.js`.

## Source-built model ports

`Inventory.want` emits one `source <repo> <commit>` record when any port recipe uses `source`. The repository and full commit pin live in `Inventory`; the pin is part of every source port's recipe checksum, so a pin update invalidates only those ports. The Termux setup script shallow-fetches that exact commit, installs the CMake/Ninja and Vulkan/OpenCL toolchain packages, builds each source port in a clean per-port build directory, and stages its own `llama-server` plus runtime `.so*` files under `~/.meridian/ports/PORT/`. Package-mode ports keep a private copy of Termux's packaged binary. No runtime port borrows another port's executable or private libraries.

## Set up Termux, one tap

src/android/java/com/meridian/port/TermuxInstall.java: Core's "Set up Termux" (Setup › Termux). It reads the newest final
release of termux/termux-app and termux/termux-api on GitHub, picks this phone's file (TermuxRelease: the phone's ABI,
the Android 7+ build), checks it against the SHA-256 the release publishes (GitHub's digest of the file, else the
release's sha256sums), checks the package name, and installs it through Android's installer (the same session code as
the family's updater, Update.session). The first time Android asks to allow Core to install apps; then it asks to
confirm each install. A Termux:API file signed differently from the installed Termux (F-Droid) is not installed: the
owner is told to take the F-Droid route. When Termux is ready, Core's setup goes on (MeridianSetup.tick).

The packages Termux's part installs are PKG_ORDER in src/main/resources/termux/meridian-setup.sh; packages.json beside it
says what each is for, in plain words, with the packages added only when needed (Parallel's languages, a build's
graphics drivers). Setup's inventory measures the download with apt-get install --print-uris.

## The Coder's tools (optional)

Termux's inventory (meridian-setup.sh --check) also lists the Coder's own tools apart from what setup installs:
binutils, radare2, openjdk-21, clang, make (ordinary Termux packages) and jadx (not a Termux package: the Coder fetches it
from github.com/skylot/jadx on its first decompile, checked against GitHub's SHA-256). They are ok or absent and never
part of needs() or ready(): a phone without them is set up. Core's Setup screen shows them under "The Coder's tools
(optional)" with one Install (bridge setup.tools, MeridianSetup.installTools: one Termux job, recorded like every setup
job, then Termux is looked at again).

## The setup recorder's report

setup/record.log keeps every step's change and every Termux job's answer while a run lasts; when every step has ended,
the report goes to files/setup/report.txt, Core data setup/report and Download/Meridian/setup-report-<time>.txt. It
ends with WHAT IS ON THE PHONE NOW: Termux's newest inventory, one line a part (packages, models, ports' engines, the
search index, each port's own model), the Coder's optional tools, and which model ports (8080-8085) answer at that
moment (a port is down until Core starts it for a job). Read from the phone, never guessed.

## Scoped Self-Test and Aurora orchestration

`SelfTest` supports an optional comma/space-separated part `scope` (`scenario(Size, scope)`, `run(Size, scope, header)`, `isValidScope(scope)`, `partNames()`) while keeping `Quick` and `Full` whole-family runs backwards-compatible. Unknown scope tokens are rejected deterministically. The `Labs` part includes the `labs.selfcheck` hook calling Parallel's `MeridianAndroidLab.selfCheck()`. Aurora may plan scope and summarize `selftest.state`, while Core's `SelfTestRun` executes behind `NativeConfirm` (`core.selftest`) and deterministic checks decide PASS/FAIL/BLOCKED (never the model).

## assurance.selftest and the engine checks (web/meridian-selftest.js)

Self-Test can be started, followed and stopped from every app. From another app the request goes into Core's data
("selftest"), Core opens and asks the owner in its own dialog; nothing starts without that. Core writes the run's state there
at every step; the page that asked shows it on the steps sheet and tells the result once. The part Engines asks every engine
something harmless and real: engines.list finds an ask no app answers, engines.<ask> checks the form of one answer. A new ask
gets its question in PROBES and its step in SelfTest.scenario.

## Aurora's models, by themselves

`MeridianSetup.aurora` runs each time Core starts, while Aurora is on: what is missing comes back from the copy Termux keeps
(`Vault`, `~/.meridian/vault/aurora-*`), else from the internet (Wi-Fi or mobile data, not while roaming), and Termux gets a
copy of what is whole. An update keeps Core's files; removing Core or clearing its data does not, and then the copy saves the
download. Every file that comes back is checked by its size and SHA-256.
