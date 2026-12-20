#!/usr/bin/env python3
"""Unit tests for tools/check/elf16k.py (Android 15/16 16 KB ELF alignment verifier)."""
import os
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import elf16k


def make_elf64(segments, endian="<"):
    """Build a minimal valid ELF64 binary with the given list of (p_type, p_offset, p_vaddr, p_align) tuples."""
    ehdr_size = 64
    phdr_size = 56
    phoff = ehdr_size
    ei_data = 1 if endian == "<" else 2
    e_ident = b"\x7fELF" + bytes([2, ei_data, 1, 0]) + b"\x00" * 8
    ehdr = e_ident + struct.pack(
        endian + "HHIQQQIHHHHHH",
        3,          # e_type = ET_DYN
        183,        # e_machine = EM_AARCH64
        1,          # e_version
        0,          # e_entry
        phoff,      # e_phoff
        0,          # e_shoff
        0,          # e_flags
        ehdr_size,  # e_ehsize
        phdr_size,  # e_phentsize
        len(segments),
        0, 0, 0,
    )
    phdrs = b"".join(
        struct.pack(endian + "IIQQQQQQ", p_type, 5, p_offset, p_vaddr, p_vaddr, 64, 64, p_align)
        for (p_type, p_offset, p_vaddr, p_align) in segments
    )
    return ehdr + phdrs


def write_zip(path, entries, cd_extra=b""):
    """Write a ZIP whose stored entries get their data padded via the LOCAL extra field.

    entries: (name, data, method, align[, misalign]) - data lands at offset % align == 0, then shifted to
    offset % 16384 == misalign when misalign is given. cd_extra=None copies the local padding length into the
    Central Directory but shifted so the CD-based estimate looks 16 KB aligned while the local data is not.
    """
    buf = bytearray()
    cd = []
    for ent in entries:
        name, data, method, align = ent[:4]
        misalign = ent[4] if len(ent) > 4 else 0
        nb = name.encode()
        off = len(buf)
        pos = off + 30 + len(nb)
        pad = (-pos) % 16384 if align >= 16384 or misalign else (-pos) % align
        pad += misalign
        extra = b"\x00" * pad
        crc = zlib.crc32(data) & 0xFFFFFFFF
        buf += struct.pack("<IHHHHHIIIHH", 0x04034B50, 20, 0, method, 0, 0x21, crc, len(data), len(data), len(nb), len(extra)) + nb + extra + data
        if cd_extra is None:
            cextra = b"\x00" * ((-(off + 30 + len(nb))) % 16384)
        else:
            cextra = cd_extra
        cd.append(struct.pack("<IHHHHHHIIIHHHHHII", 0x02014B50, 20, 20, 0, method, 0, 0x21, crc, len(data), len(data), len(nb), len(cextra), 0, 0, 0, 0, off) + nb + cextra)
    cdoff = len(buf)
    cdb = b"".join(cd)
    buf += cdb + struct.pack("<IHHHHIIH", 0x06054B50, 0, 0, len(cd), len(cd), len(cdb), cdoff, 0)
    with open(path, "wb") as f:
        f.write(bytes(buf))


class Elf16kTest(unittest.TestCase):
    def test_4kb_aligned_elf_fails(self):
        raw = make_elf64([(elf16k.PT_LOAD, 0x0, 0x0, 4096)])
        errs = elf16k.check_elf_bytes(raw, "lib4k.so")
        self.assertEqual(len(errs), 1)
        self.assertIn("4096", errs[0])

    def test_16kb_aligned_elf_passes(self):
        raw = make_elf64([
            (elf16k.PT_LOAD, 0x0, 0x0, 16384),
            (elf16k.PT_LOAD, 0x4000, 0x4000, 16384),
        ])
        self.assertEqual(elf16k.check_elf_bytes(raw, "lib16k.so"), [])

    def test_64kb_aligned_elf_passes(self):
        raw = make_elf64([(elf16k.PT_LOAD, 0x0, 0x0, 65536)])
        self.assertEqual(elf16k.check_elf_bytes(raw, "lib64k.so"), [])

    def test_mixed_segments_fail(self):
        raw = make_elf64([
            (elf16k.PT_LOAD, 0x0, 0x0, 16384),
            (elf16k.PT_LOAD, 0x4000, 0x4000, 4096),
        ])
        errs = elf16k.check_elf_bytes(raw, "libmixed.so")
        self.assertEqual(len(errs), 1)
        self.assertIn("PT_LOAD[1]", errs[0])

    def test_offset_vaddr_incongruent_mod_16k_fails(self):
        raw = make_elf64([(elf16k.PT_LOAD, 0x1000, 0x2000, 16384)])
        errs = elf16k.check_elf_bytes(raw, "libskew.so")
        self.assertEqual(len(errs), 1)
        self.assertIn("not congruent", errs[0])

    def test_apk_inspection(self):
        good = make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)])
        bad = make_elf64([(elf16k.PT_LOAD, 0, 0, 4096)])
        with tempfile.TemporaryDirectory(prefix="elf16k-apk-") as tmp:
            ok_apk = os.path.join(tmp, "ok.apk")
            write_zip(ok_apk, [("lib/arm64-v8a/libgood.so", good, 0, 16384)])
            self.assertEqual(elf16k.check_apk(ok_apk), [])

            bad_apk = os.path.join(tmp, "bad.apk")
            write_zip(bad_apk, [("lib/arm64-v8a/libgood.so", good, 0, 16384), ("lib/arm64-v8a/libbad.so", bad, 0, 16384)])
            errs = elf16k.check_apk(bad_apk)
            self.assertEqual(len(errs), 1)
            self.assertIn("libbad.so", errs[0])

    def test_apk_so_stored_at_16k_offset_passes(self):
        good = make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)])
        with tempfile.TemporaryDirectory(prefix="elf16k-zip-") as tmp:
            apk = os.path.join(tmp, "a.apk")
            write_zip(apk, [("AndroidManifest.xml", b"x" * 77, 0, 4), ("lib/x86_64/liba.so", good, 0, 16384)])
            self.assertEqual(elf16k.check_apk(apk), [])
            self.assertEqual(elf16k.main([apk]), 0)

    def test_apk_so_deflated_fails(self):
        good = make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)])
        with tempfile.TemporaryDirectory(prefix="elf16k-zip-") as tmp:
            apk = os.path.join(tmp, "a.apk")
            with zipfile.ZipFile(apk, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("lib/arm64-v8a/liba.so", good)
            errs = elf16k.check_apk(apk)
            self.assertEqual(len(errs), 1)
            self.assertIn("compressed", errs[0])

    def test_apk_so_at_4k_only_offset_fails(self):
        good = make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)])
        with tempfile.TemporaryDirectory(prefix="elf16k-zip-") as tmp:
            apk = os.path.join(tmp, "a.apk")
            write_zip(apk, [("lib/arm64-v8a/liba.so", good, 0, 4096, 4096)])
            errs = elf16k.check_apk(apk)
            self.assertEqual(len(errs), 1)
            self.assertIn("not 16 KB aligned", errs[0])

    def test_32bit_so_offset_is_not_checked(self):
        elf32 = b"\x7fELF" + bytes([1, 1, 1]) + b"\x00" * 60
        with tempfile.TemporaryDirectory(prefix="elf16k-zip-") as tmp:
            apk = os.path.join(tmp, "a.apk")
            with zipfile.ZipFile(apk, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("lib/arm64-v8a/libold.so", elf32)
            self.assertEqual(elf16k.check_apk(apk), [])

    def test_local_extra_differs_from_central_directory(self):
        good = make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)])
        with tempfile.TemporaryDirectory(prefix="elf16k-zip-") as tmp:
            # local header carries the 16 KB padding, central directory has no extra: real offset is aligned
            ok = os.path.join(tmp, "ok.apk")
            write_zip(ok, [("lib/arm64-v8a/liba.so", good, 0, 16384)], cd_extra=b"")
            with zipfile.ZipFile(ok) as zf:
                zi = zf.getinfo("lib/arm64-v8a/liba.so")
                self.assertEqual(len(zi.extra), 0)
                with open(ok, "rb") as fh:
                    self.assertEqual(elf16k.local_data_offset(fh, zi) % 16384, 0)
                self.assertNotEqual((zi.header_offset + 30 + len(zi.filename)) % 16384, 0)
            self.assertEqual(elf16k.check_apk(ok), [])
            # central directory claims an extra that would make it look aligned, the local header does not
            bad = os.path.join(tmp, "bad.apk")
            write_zip(bad, [("lib/arm64-v8a/liba.so", good, 0, 4096, 4096)], cd_extra=None)
            with zipfile.ZipFile(bad) as zf:
                zi = zf.getinfo("lib/arm64-v8a/liba.so")
                self.assertEqual((zi.header_offset + 30 + len(zi.filename) + len(zi.extra)) % 16384, 0)
            errs = elf16k.check_apk(bad)
            self.assertEqual(len(errs), 1)
            self.assertIn("not 16 KB aligned", errs[0])

    def test_apksign_write_aligned_passes_end_to_end(self):
        try:
            sys.path.insert(0, os.path.join(elf16k.ROOT, "tools"))
            import apksign
        except ImportError as e:
            self.skipTest("apksign needs python-cryptography: %s" % e)
        good = make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)])
        dt = (2026, 12, 20, 12, 0, 0)
        entries = [
            ("AndroidManifest.xml", b"m" * 1234, 8, dt, 0),
            ("classes.dex", b"d" * 5001, 0, dt, 0),
            ("lib/arm64-v8a/libmeridian.so", good + b"\x00" * 333, 0, dt, 0),
            ("resources.arsc", b"r" * 99, 0, dt, 0),
            ("lib/x86_64/libmeridian.so", good, 0, dt, 0),
            ("lib/armeabi-v7a/libold.so", b"\x7fELF" + bytes([1, 1, 1]) + b"\x00" * 60, 0, dt, 0),
        ]
        with tempfile.TemporaryDirectory(prefix="elf16k-sign-") as tmp:
            apk = os.path.join(tmp, "signed.apk")
            apksign.write_aligned(entries, apk)
            self.assertEqual(elf16k.check_apk(apk), [])
            r = subprocess.run([sys.executable, os.path.join(HERE, "elf16k.py"), apk], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_config_check_catches_missing_cmake_and_cargo_flags(self):
        with tempfile.TemporaryDirectory(prefix="elf16k-cfg-") as tmp:
            cm = os.path.join(tmp, "foo", "src", "android", "cpp", "CMakeLists.txt")
            os.makedirs(os.path.dirname(cm), exist_ok=True)
            with open(cm, "w", encoding="utf-8") as fh:
                fh.write("add_library(demo SHARED demo.cpp)\n")
            cg = os.path.join(tmp, "native", ".cargo", "config.toml")
            os.makedirs(os.path.dirname(cg), exist_ok=True)
            with open(cg, "w", encoding="utf-8") as fh:
                fh.write("[target.aarch64-linux-android]\nrustflags = []\n")
            errs, _ = elf16k.check_configs(tmp)
            self.assertTrue(any("CMakeLists.txt" in e for e in errs), errs)
            self.assertTrue(any("aarch64-linux-android" in e for e in errs), errs)
            self.assertTrue(any("x86_64-linux-android" in e for e in errs), errs)

    def test_repo_configs_pass_and_cli_exits_cleanly(self):
        errs, (n_cm, n_cg, _n_so) = elf16k.check_configs(elf16k.ROOT)
        self.assertEqual(errs, [], errs)
        self.assertGreaterEqual(n_cm, 2)
        self.assertEqual(n_cg, 1)

        with tempfile.TemporaryDirectory(prefix="elf16k-cli-") as tmp:
            f4k = os.path.join(tmp, "bad.so")
            f16k = os.path.join(tmp, "good.so")
            with open(f4k, "wb") as fh:
                fh.write(make_elf64([(elf16k.PT_LOAD, 0, 0, 4096)]))
            with open(f16k, "wb") as fh:
                fh.write(make_elf64([(elf16k.PT_LOAD, 0, 0, 16384)]))
            r_bad = subprocess.run([sys.executable, os.path.join(HERE, "elf16k.py"), f4k], capture_output=True, text=True)
            r_good = subprocess.run([sys.executable, os.path.join(HERE, "elf16k.py"), f16k], capture_output=True, text=True)
            self.assertEqual(r_bad.returncode, 1)
            self.assertEqual(r_good.returncode, 0)


if __name__ == "__main__":
    unittest.main()
