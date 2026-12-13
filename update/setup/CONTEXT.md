

src/android: Update (window.MeridianUpdate), moved unchanged from the old shared Java.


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

