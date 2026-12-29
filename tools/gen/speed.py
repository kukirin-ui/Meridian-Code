#!/usr/bin/env python3
"""What makes a model faster on a phone (engine/build-manager/conf/speed-known.json) as cards of the one shared library.
Run after that file changed. --check says whether the pack is up to date (tools/check/check.py)."""
import json, pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]
PACK, SRC = ROOT / "library/pack/src/main/resources/knowledge-pack.json", ROOT / "engine/build-manager/conf/speed-known.json"

def slug(t): return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:70].strip("-")
def text(v): return ", ".join(map(str, v)) if isinstance(v, list) else str(v or "")

def cards():
    d, out, ids = json.loads(SRC.read_text("utf-8")), [], set()
    def add(i, title, problem, lines, asked):
        n = i
        while n in ids: n += "-2"
        ids.add(n)
        out.append({"id": n, "kind": "fix", "status": "verified", "cat": "speed", "area": "localai", "title": title, "problem": problem, "symptoms": "", "src": "engine/build-manager/conf/speed-known.json",
                    "body": "\n".join(["# " + title] + ["- **%s:** %s" % (k, v) for k, v in lines if v]), "asked": asked})
    for s in d["switches"]:
        add("speed-switch-" + slug(s["switch"]), "llama.cpp switch " + s["switch"], s["what_it_does"],
            [("What it does", s["what_it_does"]), ("Gain", text(s["gain"])), ("Price", text(s["loss"])), ("Since", text(s["since_version"])), ("Chips", text(s["chips"])), ("Known crashes", "; ".join(s["crashes"])),
             ("How to see that it is on", text(s["how_to_see_that_it_is_on"])), ("Source", s["link"] + " (read 2026-12-28)")], "what does " + s["switch"].split(" ")[0] + " do in llama.cpp")
    for m in d["methods"]:
        add("speed-moe-" + slug(m["title"]), "Mixture of experts larger than memory: " + m["title"], m["idea"].split(". ")[0] + ".",
            [("Idea", m["idea"]), ("Measured", m["measured"]), ("Code and licence", m["licence"]), ("Risk", m["risk"]), ("Source", " ".join(m["links"]) + " (read 2026-12-28)")], "run a MoE model bigger than RAM on a phone faster")
    return out

def main():
    raw = PACK.read_text("utf-8"); j = json.loads(raw); want = cards(); have = [c for c in j["cards"] if c.get("cat") == "speed"]
    if want == have: print("speed: %d cards" % len(want)); return 0
    if "--check" in sys.argv: print("out of date: the speed cards (run python3 tools/gen/speed.py)"); return 1
    j["cards"] = [c for c in j["cards"] if c.get("cat") != "speed"] + want
    PACK.write_text(json.dumps(j, ensure_ascii=raw.isascii(), separators=(",", ":") if '": ' not in raw[:2000] else (", ", ": ")) + ("\n" if raw.endswith("\n") else ""), "utf-8")
    print("speed: %d cards, %d in all" % (len(want), len(j["cards"]))); return 0
if __name__ == "__main__": sys.exit(main())
