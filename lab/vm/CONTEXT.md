# Android VM

Parallel's Android VM lab, phase 0: whether this phone runs a virtual machine through Android's own Virtualization
Framework (AVF), the two permissions it needs, and a small Linux guest booted with its console on the Labs tab. It is
the go/no-go step before a full Android guest.

- Kind: service · state: built · after: kernel/json, kernel/tasks · web after: phone/elevation

## How it works

- `Probe` decides from the phone's facts (Android version, the feature `android.software.virtualization_framework`,
  the VirtualMachineManager, its capabilities, the two permissions) and names the first one that stops a VM. The
  Android side (`AvfProbe`) only reads the facts, so the decision is the same on the phone and in the tests.
- `Guest` pins the test guest: Alpine Linux 3.25.0's aarch64 "virt" kernel and initramfs from Alpine's netboot release,
  by size and SHA-256. They are downloaded when the owner asks, never shipped in the APK.
- `Fetch` downloads one pinned file over https into a `.part` file and keeps it only when its size and SHA-256 match.
- `KernelImage` unpacks the plain arm64 Image from Alpine's EFI zboot kernel (gzip), the file AVF boots.
- `Machine` is one VM's life: start, the console and log readers, stop, and Android's stop and error callbacks in words.
  A callback from an older VM changes nothing. AVF blocks a VM whose captured output nobody reads, so a VM whose reader
  cannot start is stopped at once.
- `Console` keeps the last 4000 lines, without terminal colours, and tells a reader how many lines it missed.
- `Lab` ties them together for the page: prepare (download, check, unpack), the spec to boot, and the status.

On the phone (`src/android`): `VmLab` is the one Lab of Parallel's process, its files in Parallel's own storage
(files/vm/<guest>). Its pools: `lab.vm.work` (download, boot, stop, in order), `lab.vm.events` (AVF's callbacks) and
`lab.vm.streams` (the readers). `AvfHypervisor` boots a non-protected custom-image VM with one vCPU, the config of
AOSP's Terminal app. `VmService` keeps the VM alive while the screen is gone.

## The page and the permissions

Parallel › Labs › Android VM (`web/meridian-vm-lab.js`) shows four steps, each only when the one before it is done: this
phone (Probe's report), the permissions, the test guest, the VM with its console. Its bridge, `VmBridge`
(window.MeridianVm, registered by Parallel's shell), has narrow methods only: probe, status, console, prepare, start and
stop; the page cannot name a file, a URL, a kernel or a command.

MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE are not given to a sideloaded app; `pm grant` gives them for
development. Parallel's manifest requests both (a permission an app does not request cannot be granted). Allow shows what
Core will do; a second tap (Grant) sends Core's typed operation `vm.grant` (phone/elevation Ops: fixed text, only for
Parallel as the caller); Take back sends `vm.revoke`. A VM is never started without them: a VM started without them
leaves its storage broken (android-avf-stubs' README).

The AVF classes come from the stubs `io.freund.adrian.android.virtualmachine:avf-stubs:1.0` (Maven Central, Apache-2.0),
pinned in tools/build/natives.json as compile-only (`"dex": false`): neither their classes nor their native library go
into the APK, as the stubs' README asks; the phone's own classes run.

## Not built yet

- A full Android guest, and its GPU through a Termux render server (Mesa Venus).

## Sources

- AVF's framework-virtualization README: https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/heads/main/libs/framework-virtualization/README.md
- AOSP Terminal app (android-16.0.0_r2): https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/tags/android-16.0.0_r2/android/TerminalApp/
- Alpine netboot release: https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/aarch64/netboot-3.25.0/
