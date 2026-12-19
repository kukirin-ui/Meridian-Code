#!/usr/bin/env python3
"""COMMANDS.md from tools/commands/commands.json: every command the owner runs, in one place.
   python3 tools/gen/commands.py            write COMMANDS.md
   python3 tools/gen/commands.py --check    fail when COMMANDS.md is stale, or a command names a script (sh/node/python3
                                            tools/... or ports/...) that is not in the repository"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "tools", "commands", "commands.json")
OUT = os.path.join(ROOT, "COMMANDS.md")

def render(d):
    out = ["# Commands", "", "Every command to run on the phone, in Termux, in one place. Made from `tools/commands/commands.json`",
           "(`python3 tools/gen/commands.py`); `tools/check/check.py` fails when this file is stale or a command names a script",
           "that is gone, so what is here always runs. Each is one line: copy it whole.", ""]
    for g in d["groups"]:
        out += ["## " + g["name"], ""]
        for c in g["commands"]:
            out += [c["what"], "", "```", c["cmd"], "```", ""]
    return "\n".join(out).rstrip() + "\n"

def scripts(cmd):
    found = []
    for m in re.finditer(r"(?:^|\s)(?:sh|node|python3)\s+((?:tools|ports|engine|agent|fixer|front)/[^\s;&|]+)", cmd):
        p = m.group(1)
        if "$" in p:
            for port in ("8080", "8081", "8082", "8083", "8084", "8085"): found.append(p.replace("$p", port))
        else: found.append(p)
    return found

def main():
    d = json.load(open(SRC, encoding="utf-8"))
    text = render(d)
    if "--check" in sys.argv:
        errs = []
        for g in d["groups"]:
            for c in g["commands"]:
                if "\n" in c["cmd"]: errs.append("commands: not one line: " + c["what"])
                for p in scripts(c["cmd"]):
                    if not os.path.isfile(os.path.join(ROOT, p)): errs.append("commands: " + p + " is not in the repository (" + c["what"] + ")")
        if not os.path.isfile(OUT) or open(OUT, encoding="utf-8").read() != text: errs.append("commands: COMMANDS.md is stale: run python3 tools/gen/commands.py")
        if errs: print("\n".join(errs)); sys.exit(1)
        print("commands ok"); return
    open(OUT, "w", encoding="utf-8").write(text); print("wrote COMMANDS.md")

if __name__ == "__main__":
    main()
