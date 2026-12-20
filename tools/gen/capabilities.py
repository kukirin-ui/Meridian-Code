#!/usr/bin/env python3
"""CAPABILITIES.md from tools/capabilities/capabilities.json: what Meridian can do, in one place.
   python3 tools/gen/capabilities.py            write CAPABILITIES.md
   python3 tools/gen/capabilities.py --check    fail when CAPABILITIES.md is stale, or an entry names a station that does
                                                not exist or is not built (its station.json state)"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "tools", "capabilities", "capabilities.json")
OUT = os.path.join(ROOT, "CAPABILITIES.md")

def render(d):
    out = ["# Capabilities", "", "What Meridian can do, by app and engine. Each line names the station or stations that do it. Made from",
           "`tools/capabilities/capabilities.json` (`python3 tools/gen/capabilities.py`); `tools/check/check.py` fails when this file",
           "is stale or a station named here is missing or not built. Proof on the phone comes from Self-Test, not from this list.", ""]
    for g in d["groups"]:
        out += ["## " + g["name"], ""]
        for c in g["items"]:
            out.append("- **" + c["name"] + "**: " + c["what"] + " (" + ", ".join("`" + s + "`" for s in c["stations"]) + ")")
        out.append("")
    return "\n".join(out).rstrip() + "\n"

def problems(d):
    errs, seen = [], set()
    for g in d["groups"]:
        if not g.get("items"): errs.append("capabilities: group " + g["name"] + " is empty")
        for c in g["items"]:
            key = g["name"] + " / " + c.get("name", "")
            if key in seen: errs.append("capabilities: " + key + " is listed twice")
            seen.add(key)
            if not c.get("name") or not c.get("what") or not c.get("stations"): errs.append("capabilities: " + key + " needs a name, what it does and its stations")
            if "\n" in c.get("what", ""): errs.append("capabilities: " + key + " is not one line")
            for s in c.get("stations", []):
                f = os.path.join(ROOT, s, "station.json")
                if not os.path.isfile(f): errs.append("capabilities: " + key + " names " + s + ", which is not a station"); continue
                state = json.load(open(f, encoding="utf-8")).get("state")
                if state != "built": errs.append("capabilities: " + key + " names " + s + ", which is " + str(state) + ", not built")
    return errs

def main():
    d = json.load(open(SRC, encoding="utf-8"))
    text = render(d)
    if "--check" in sys.argv:
        errs = problems(d)
        if not os.path.isfile(OUT) or open(OUT, encoding="utf-8").read() != text: errs.append("capabilities: CAPABILITIES.md is stale: run python3 tools/gen/capabilities.py")
        if errs: print("\n".join(errs)); sys.exit(1)
        print("capabilities ok"); return
    open(OUT, "w", encoding="utf-8").write(text); print("wrote CAPABILITIES.md")

if __name__ == "__main__":
    main()
