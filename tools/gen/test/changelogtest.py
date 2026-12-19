#!/usr/bin/env python3
"""Proves changelog.py writes newest first and --check fails when stale."""
import os, subprocess, sys, tempfile, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
GEN = os.path.join(ROOT, "tools", "gen", "changelog.py")
fails = 0

def ok(c, n):
    global fails
    print(("ok   " if c else "FAIL ") + n)
    if not c: fails += 1

# order: first section is the highest version
out = subprocess.check_output([sys.executable, GEN], cwd=ROOT, text=True)
text = open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8").read()
heads = [ln for ln in text.splitlines() if ln.startswith("## ")]
ok(len(heads) >= 2, "at least two versions")
def ver(h):
    return tuple(int(p) if p.isdigit() else 0 for p in h.split()[1].replace("(", "").split("."))
ok(ver(heads[0]) >= ver(heads[1]), "newest first")

# --check passes on a fresh file
r = subprocess.run([sys.executable, GEN, "--check"], cwd=ROOT, capture_output=True, text=True)
ok(r.returncode == 0, "--check passes when current")

# --check fails when stale
path = os.path.join(ROOT, "CHANGELOG.md")
old = open(path, encoding="utf-8").read()
open(path, "w", encoding="utf-8").write(old + "\nstale\n")
r = subprocess.run([sys.executable, GEN, "--check"], cwd=ROOT, capture_output=True, text=True)
ok(r.returncode != 0, "--check fails when stale")
open(path, "w", encoding="utf-8").write(old)

print(fails and f"{fails} failed" or "all passed")
sys.exit(1 if fails else 0)
