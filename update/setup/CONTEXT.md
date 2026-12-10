

src/android: Update (window.MeridianUpdate), moved unchanged from the old shared Java.


## Source-built model ports

`Inventory.want` emits one `source <repo> <commit>` record when any port recipe uses `source`. The repository and full commit pin live in `Inventory`; the pin is part of every source port's recipe checksum, so a pin update invalidates only those ports. The Termux setup script shallow-fetches that exact commit, installs the CMake/Ninja and Vulkan/OpenCL toolchain packages, builds each source port in a clean per-port build directory, and stages its own `llama-server` plus runtime `.so*` files under `~/.meridian/ports/PORT/`. Package-mode ports keep a private copy of Termux's packaged binary. No runtime port borrows another port's executable or private libraries.
