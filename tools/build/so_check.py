#!/usr/bin/env python3
"""A native library fit for the APK: 16 KB pages (tools/check/elf16k.py) and only Android's own libraries as needs.

    python3 tools/build/so_check.py <lib.so> [...]
    python3 tools/build/so_check.py --apk <app.apk>     every lib/arm64-v8a/*.so in it; a library may also need
                                                        another library the same APK carries

A library built with Termux's clang (tools/build/termux-android.cmake, native/build.sh in Termux) runs on the phone
only when it needs nothing Termux has and Android has not: each DT_NEEDED must be one of Android's public NDK
libraries, or libc++_shared.so, which the APK carries (tools/build/android_deps.py). A library that names a Termux
library, or carries a run path into Termux, is refused before it reaches an APK.
"""
import os
import struct
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "check"))
import elf16k  # noqa: E402

# Android's stable NDK libraries (developer.android.com/ndk/guides/stable_apis), and the C++ runtime the APK carries
ANDROID_LIBS = {"libc.so", "libm.so", "libdl.so", "liblog.so", "libandroid.so", "libz.so", "libjnigraphics.so",
                "libEGL.so", "libGLESv2.so", "libGLESv3.so", "libvulkan.so", "libOpenSLES.so", "libaaudio.so",
                "libamidi.so", "libmediandk.so", "libnativewindow.so", "libneuralnetworks.so", "libsync.so",
                "libbinder_ndk.so", "libcamera2ndk.so", "libc++_shared.so"}
DT_NEEDED, DT_STRTAB, DT_RPATH, DT_RUNPATH, PT_DYNAMIC = 1, 5, 15, 29, 2


def dynamic(data):
    """DT_NEEDED names and run paths of a 64-bit little-endian ELF"""
    if data[:4] != b"\x7fELF" or data[4] != 2 or data[5] != 1:
        return None
    phoff, = struct.unpack_from("<Q", data, 0x20)
    phentsize, phnum = struct.unpack_from("<HH", data, 0x36)
    loads, dyn = [], None
    for i in range(phnum):
        p_type, _, p_offset, p_vaddr, _, p_filesz, _, _ = struct.unpack_from("<IIQQQQQQ", data, phoff + i * phentsize)
        if p_type == 1:
            loads.append((p_vaddr, p_offset, p_filesz))
        elif p_type == PT_DYNAMIC:
            dyn = (p_offset, p_filesz)
    if not dyn:
        return [], []
    def off(vaddr):
        for v, o, n in loads:
            if v <= vaddr < v + n:
                return o + vaddr - v
        return None
    entries, strtab = [], None
    for i in range(dyn[1] // 16):
        tag, val = struct.unpack_from("<qQ", data, dyn[0] + i * 16)
        if tag == 0:
            break
        if tag == DT_STRTAB:
            strtab = off(val)
        entries.append((tag, val))
    def name(i):
        end = data.index(b"\0", strtab + i)
        return data[strtab + i:end].decode("utf-8", "replace")
    if strtab is None:
        return [], []
    needed = [name(v) for t, v in entries if t == DT_NEEDED]
    paths = [name(v) for t, v in entries if t in (DT_RPATH, DT_RUNPATH)]
    return needed, paths


def check(path, data=None, also=()):
    if data is None:
        errs = list(elf16k.check_elf_file(path))
        data = open(path, "rb").read()
    else:
        errs = list(elf16k.check_elf_bytes(data, path))
    d = dynamic(data)
    if d is None:
        errs.append("%s: not a 64-bit little-endian ELF" % path)
        return errs
    needed, paths = d
    for n in needed:
        if n not in ANDROID_LIBS and n not in also:
            errs.append("%s: needs %s, which is not one of Android's own libraries (a Termux library?)" % (path, n))
    for p in paths:
        # $ORIGIN is the library's own folder, the APK's lib/arm64-v8a: prebuilt libraries (sherpa-onnx's onnxruntime)
        # carry it, and it looks nowhere else. Any other directory (Termux's above all) is refused.
        if all(d in ("$ORIGIN", "${ORIGIN}") for d in p.split(":")):
            continue
        errs.append("%s: carries a run path (%s); an app's library must not look outside the APK" % (path, p))
    return errs


def main(argv):
    if not argv:
        print(__doc__.strip().splitlines()[2].strip())
        return 2
    errs = []
    if argv[0] == "--apk":
        import zipfile
        n = 0
        for apk in argv[1:]:
            with zipfile.ZipFile(apk) as z:
                libs = [x for x in z.namelist() if x.startswith("lib/arm64-v8a/") and x.endswith(".so")]
                carried = {x.rsplit("/", 1)[1] for x in libs}
                for x in libs:
                    errs.extend(check(apk + "!" + x, z.read(x), carried)); n += 1
        argv = ["x"] * n
    else:
        for p in argv:
            errs.extend(check(p))
    for e in errs:
        print("FAIL " + e)
    if not errs:
        print("ok   %d librar%s: 16 KB pages, Android's own libraries only" % (len(argv), "y" if len(argv) == 1 else "ies"))
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
