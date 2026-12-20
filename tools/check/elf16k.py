#!/usr/bin/env python3
"""Android 15/16 16 KB ELF page-alignment verifier and build-config check.

    python3 tools/check/elf16k.py --check           verify Android native build configs (and any committed .so files)
    python3 tools/check/elf16k.py <file.so|app.apk> verify ELF64 PT_LOAD p_align >= 16384 on real binaries or APKs;
                                                    in APKs every 64-bit .so must also be stored uncompressed at a 16 KB data offset

Android 15+ devices with 16 KB memory pages require every 64-bit native library (arm64-v8a, x86_64) to have every
PT_LOAD program header aligned to at least 16384 bytes (0x4000), with p_offset % 16384 == p_vaddr % 16384, and
Android CMake / Rust linker configs to pass -Wl,-z,max-page-size=16384.
"""
import os
import re
import struct
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PAGE_16K = 16384
PT_LOAD = 1
ELF_MAGIC = b"\x7fELF"
SKIP_DIRS = {".git", "node_modules", "build", ".gradle", "target", ".cache"}
ABI_64 = ("arm64-v8a", "x86_64")


def check_elf_bytes(data, label="<memory>"):
    """Verify an ELF binary's PT_LOAD segments satisfy Android 16 KB alignment.

    Returns a list of error strings (empty when compliant).
    ELF32 binaries (e.g. armeabi-v7a) are not subject to Android's 64-bit 16 KB page requirement and return [].
    """
    if len(data) < 64 or data[:4] != ELF_MAGIC:
        return ["%s: not a valid ELF file" % label]
    ei_class = data[4]
    ei_data = data[5]
    if ei_class == 1:
        return []  # 32-bit ELF (armeabi-v7a)
    if ei_class != 2:
        return ["%s: unknown ELF class %d" % (label, ei_class)]
    if ei_data == 1:
        endian = "<"
    elif ei_data == 2:
        endian = ">"
    else:
        return ["%s: unknown ELF endianness %d" % (label, ei_data)]

    e_phoff = struct.unpack_from(endian + "Q", data, 32)[0]
    e_phentsize, e_phnum = struct.unpack_from(endian + "HH", data, 54)
    if e_phnum == 0:
        return ["%s: ELF64 has no program headers" % label]
    if e_phentsize < 56:
        return ["%s: invalid ELF64 program header entry size %d" % (label, e_phentsize)]
    if e_phoff + e_phentsize * e_phnum > len(data):
        return ["%s: truncated ELF64 program header table" % label]

    errs = []
    load_count = 0
    for i in range(e_phnum):
        off = e_phoff + i * e_phentsize
        p_type, _p_flags, p_offset, p_vaddr, _p_paddr, _p_filesz, _p_memsz, p_align = struct.unpack_from(
            endian + "IIQQQQQQ", data, off
        )
        if p_type != PT_LOAD:
            continue
        load_count += 1
        is_pow2 = p_align > 0 and (p_align & (p_align - 1)) == 0
        if p_align < PAGE_16K or (p_align % PAGE_16K) != 0 or not is_pow2:
            errs.append(
                "%s: PT_LOAD[%d] p_align=%d (0x%x) is not a 16 KB multiple (>= %d)"
                % (label, load_count - 1, p_align, p_align, PAGE_16K)
            )
        if (p_offset % PAGE_16K) != (p_vaddr % PAGE_16K):
            errs.append(
                "%s: PT_LOAD[%d] p_offset (0x%x) and p_vaddr (0x%x) are not congruent mod %d"
                % (label, load_count - 1, p_offset, p_vaddr, PAGE_16K)
            )
    if load_count == 0:
        errs.append("%s: ELF64 has no PT_LOAD segments" % label)
    return errs


def check_elf_file(path):
    try:
        with open(path, "rb") as f:
            data = f.read()
    except OSError as e:
        return ["%s: cannot read (%s)" % (path, e)]
    return check_elf_bytes(data, path)


LFH_SIG = b"PK\x03\x04"
LFH_SIZE = 30


def local_data_offset(fh, zinfo):
    """Byte offset of an entry's data, read from its real Local File Header (not the Central Directory extra)."""
    fh.seek(zinfo.header_offset)
    hdr = fh.read(LFH_SIZE)
    if len(hdr) != LFH_SIZE or hdr[:4] != LFH_SIG:
        raise ValueError("bad local file header at 0x%x" % zinfo.header_offset)
    name_len, extra_len = struct.unpack_from("<HH", hdr, 26)
    return zinfo.header_offset + LFH_SIZE + name_len + extra_len


def check_apk(path):
    """Inspect all 64-bit native .so libraries inside an APK/ZIP archive.

    Every ELF64 .so must have 16 KB PT_LOAD alignment, be stored uncompressed (method 0), and its data must start at
    a 16 KB file offset so Android can mmap it straight from the APK on 16 KB page devices.
    """
    errs = []
    try:
        with zipfile.ZipFile(path, "r") as zf, open(path, "rb") as fh:
            for zinfo in zf.infolist():
                name = zinfo.filename
                if not name.startswith("lib/") or not name.endswith(".so"):
                    continue
                parts = name.split("/")
                if len(parts) < 3 or parts[1] not in ABI_64:
                    continue
                label = "%s!%s" % (path, name)
                data = zf.read(name)
                errs.extend(check_elf_bytes(data, label))
                if len(data) < 5 or data[:4] != ELF_MAGIC or data[4] != 2:
                    continue
                if zinfo.compress_type != zipfile.ZIP_STORED:
                    errs.append("%s: 64-bit .so is compressed (method %d), must be stored uncompressed" % (label, zinfo.compress_type))
                    continue
                try:
                    off = local_data_offset(fh, zinfo)
                except ValueError as e:
                    errs.append("%s: %s" % (label, e))
                    continue
                if off % PAGE_16K:
                    errs.append("%s: data offset 0x%x in the APK is not 16 KB aligned (%d)" % (label, off, off % PAGE_16K))
    except (OSError, zipfile.BadZipFile) as e:
        return ["%s: cannot open archive (%s)" % (path, e)]
    return errs


def check_configs(root=ROOT):
    """Verify Android CMakeLists.txt, Rust .cargo/config.toml, and any committed .so files under root."""
    errs = []
    checked_cmake = 0
    checked_cargo = 0
    checked_so = 0

    for dp, dn, fn in os.walk(root):
        dn[:] = [d for d in dn if d not in SKIP_DIRS]
        for f in fn:
            full = os.path.join(dp, f)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            if f == "CMakeLists.txt" and "/android/" in "/" + rel:
                checked_cmake += 1
                with open(full, encoding="utf-8", errors="ignore") as fh:
                    text = fh.read()
                if "SHARED" in text and "-Wl,-z,max-page-size=16384" not in text:
                    errs.append(
                        "%s: Android SHARED library is missing -Wl,-z,max-page-size=16384" % rel
                    )
            elif f.endswith(".so"):
                checked_so += 1
                errs.extend(check_elf_file(full))

    cargo_cfg = os.path.join(root, "native", ".cargo", "config.toml")
    if os.path.isfile(cargo_cfg):
        checked_cargo += 1
        with open(cargo_cfg, encoding="utf-8", errors="ignore") as fh:
            text = fh.read()
        for target in ("aarch64-linux-android", "x86_64-linux-android"):
            sec = re.search(
                r"\[target\." + re.escape(target) + r"\](.*?)(?=\n\[|\Z)",
                text,
                re.S,
            )
            if not sec:
                errs.append("native/.cargo/config.toml: missing [target.%s] section" % target)
            elif "-Wl,-z,max-page-size=16384" not in sec.group(1):
                errs.append(
                    "native/.cargo/config.toml: [target.%s] is missing -Wl,-z,max-page-size=16384" % target
                )

    eng_sh = os.path.join(root, "tools", "build", "engine", "build-engine.sh")
    if os.path.isfile(eng_sh):
        with open(eng_sh, encoding="utf-8", errors="ignore") as fh:
            text = fh.read()
        if "-Wl,-z,max-page-size=16384" not in text:
            errs.append("tools/build/engine/build-engine.sh: Android NDK cmake build is missing -Wl,-z,max-page-size=16384")

    apksign = os.path.join(root, "tools", "apksign.py")
    if os.path.isfile(apksign):
        with open(apksign, encoding="utf-8", errors="ignore") as fh:
            text = fh.read()
        if re.search(r"align\s*=\s*4096\s+if\s+name\.endswith\(['\"]\.so['\"]\)", text):
            errs.append("tools/apksign.py: .so zip alignment is 4096 instead of 16384 (Android 15/16 16 KB page size)")

    return errs, (checked_cmake, checked_cargo, checked_so)


def main(argv):
    if not argv or "--check" in argv:
        errs, (n_cm, n_cg, n_so) = check_configs(ROOT)
        for e in errs:
            print("elf16k: " + e)
        if errs:
            print("elf16k: %d problem(s)" % len(errs))
            return 1
        print("elf16k: ok (%d Android CMake, %d Cargo config, %d .so checked)" % (n_cm, n_cg, n_so))
        return 0

    errs = []
    for path in argv:
        if path.endswith((".apk", ".zip")):
            errs.extend(check_apk(path))
        else:
            errs.extend(check_elf_file(path))
    for e in errs:
        print("elf16k: " + e)
    if errs:
        print("elf16k: %d problem(s)" % len(errs))
        return 1
    print("elf16k: ok (%d target(s) verified)" % len(argv))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
