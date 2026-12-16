#!/usr/bin/env python3
"""Focused consistency checks for Meridian Core documentation.

Run from any working directory:
    python3 tools/check/core-docs.py
"""
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[2]
errors = []

def read(path):
    p = ROOT / path
    if not p.is_file():
        errors.append(f"missing: {path}")
        return ""
    return p.read_text(encoding="utf-8")

def require(condition, message):
    if not condition:
        errors.append(message)

area = read("core/CONTEXT.md")
roadmap = read("core/ROADMAP.md")
order = read("core/ORDER")
secrets = read("core/secrets/CONTEXT.md")
hub = read("core/hub/CONTEXT.md")
page = read("front/core/web/core-page.js")
manifest = read("front/core/src/android/AndroidManifest.xml")
manual = read("docs/manual/core.md")

rows = [line for line in order.splitlines()
        if line.strip() and not line.lstrip().startswith("#")]
require(len(rows) == 7, f"core/ORDER should list 7 stations, found {len(rows)}")
require("7 stations: 6 built, 1 merged." in area,
        "core/CONTEXT.md inventory summary is stale")
require("seven station records" in roadmap,
        "core/ROADMAP.md does not describe the seven current station records")
require("state: built" in secrets,
        "core/secrets/CONTEXT.md must describe the built station")
require("state: merged" in hub and "front/core" in hub,
        "core/hub/CONTEXT.md must identify the merged target")
require("methods are wired" not in page,
        "Core page still contains the obsolete 'methods are wired' message")
require("OpenPairing is an activity-alias below" in manifest,
        "Core manifest comment must describe the declared OpenPairing alias")
require("ModelGate" not in manual,
        "Core manual still refers to the retired ModelGate name")
require("3D hub" not in manual,
        "Core manual still describes the old 3D portal home")

built_count = merged_count = 0
for station in ("constitution", "ledger", "reasoner", "secrets", "settings", "work", "hub"):
    meta_text = read(f"core/{station}/station.json")
    try:
        meta = json.loads(meta_text)
    except json.JSONDecodeError as exc:
        errors.append(f"core/{station}/station.json is invalid JSON: {exc}")
        continue
    require(meta.get("area") == "core" and meta.get("id") == station,
            f"core/{station}/station.json identity mismatch")
    state = meta.get("state")
    context = read(f"core/{station}/CONTEXT.md")
    if state == "built":
        built_count += 1
        require("state: built" in context,
                f"core/{station}/CONTEXT.md does not match built station state")
    elif state == "merged":
        merged_count += 1
        require("state: merged" in context,
                f"core/{station}/CONTEXT.md does not match merged station state")
        require(meta.get("into") == "front/core",
                f"core/{station} is merged but does not point to front/core")
    else:
        errors.append(f"core/{station} has unexpected state: {state}")
require(built_count == 6 and merged_count == 1,
        f"expected 6 built and 1 merged Core stations, got {built_count} built and {merged_count} merged")

if errors:
    print("\n".join(f"FAIL: {e}" for e in errors))
    sys.exit(1)
print(f"Core documentation consistency: PASS ({len(rows)} stations; {built_count} built, {merged_count} merged)")
