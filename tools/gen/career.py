"""The Career Library's competencies as cards of the one shared library, so every app finds them where it finds everything else.
Run after library/career/data/professions/index.json changed. --check says whether the pack is up to date."""
import json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]
PACK = ROOT / "library/pack/src/main/resources/knowledge-pack.json"

def cards():
    out = []
    for p in json.loads((ROOT / "library/career/data/professions/index.json").read_text("utf-8"))["packages"]:
        src = {s["id"]: s for s in p["sources"]}
        names = {c["id"]: c["title"] for c in p["competencies"]}
        for c in p["competencies"]:
            title, sure = p["title"] + ": " + c["title"], c.get("status") in ("verified", "corroborated")
            b = ["# " + title, "- **Profession:** " + p["title"], "- **What the person can do:** " + c["description"], "- **Level:** " + c.get("level", "not set") + ("" if sure else ". Not yet backed by a source.")]
            if c.get("prerequisites"): b.append("- **Learn first:** " + ", ".join(names[x] for x in c["prerequisites"]))
            if c.get("evidence"): b.append("- **How to show it:** " + "; ".join(c["evidence"]))
            for s in (src[x] for x in c.get("source_ids", [])): b.append("- **Source:** " + s["title"] + " " + s.get("url", "") + (" (read " + s["read_date"] + ")" if s.get("read_date") else ""))
            out.append({"id": "career-" + c["id"].lower().replace("_", "-").replace(".", "-"), "kind": "fix", "status": "verified" if sure else "inbox", "cat": "career", "area": "career", "title": title,
                        "problem": c["description"], "symptoms": "", "src": "library/career", "body": "\n".join(b), "asked": "\n".join(c.get("asks", []))})
    return out

def main():
    raw = PACK.read_text("utf-8"); j = json.loads(raw); want = cards(); have = [c for c in j["cards"] if c.get("cat") == "career"]
    if want == have: print("career: %d cards" % len(want)); return 0
    if "--check" in sys.argv: print("out of date: the Career Library's cards (run python3 tools/gen/career.py)"); return 1
    j["cards"] = [c for c in j["cards"] if c.get("cat") != "career"] + want
    PACK.write_text(json.dumps(j, ensure_ascii=raw.isascii(), separators=(",", ":") if '": ' not in raw[:2000] else (", ", ": ")) + ("\n" if raw.endswith("\n") else ""), "utf-8")
    print("career: %d cards, %d in all" % (len(want), len(j["cards"]))); return 0
if __name__ == "__main__": sys.exit(main())
