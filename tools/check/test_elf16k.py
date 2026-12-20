#!/usr/bin/env python3
"""Unit tests for tools/check/elf16k.py (Android 15/16 16 KB ELF alignment verifier)."""
import os
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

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
            with zipfile.ZipFile(ok_apk, "w") as zf:
                zf.writestr("lib/arm64-v8a/libgood.so", good)
            self.assertEqual(elf16k.check_apk(ok_apk), [])

            bad_apk = os.path.join(tmp, "bad.apk")
            with zipfile.ZipFile(bad_apk, "w") as zf:
                zf.writestr("lib/arm64-v8a/libgood.so", good)
                zf.writestr("lib/arm64-v8a/libbad.so", bad)
            errs = elf16k.check_apk(bad_apk)
            self.assertEqual(len(errs), 1)
            self.assertIn("libbad.so", errs[0])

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
