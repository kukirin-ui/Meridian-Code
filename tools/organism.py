#!/usr/bin/env python3
"""The old system's own list of its parts (Core's Organism.java, 46 parts) carried into station.json.

    python3 tools/organism.py --old <clean-meridian checkout>           write atlas/organism.json and report
    python3 tools/organism.py --old <clean-meridian checkout> --apply   also add the fields to every station.json

Every station gets four fields (added only when missing; an existing value is never changed):
    runs        always | on-demand | daily | weekly | core-open | dormant   how often it runs
    every_min   minutes between runs (0 when it has no cadence)
    repair      the repair Health offers when it fails ("" when none)
    manual      one sentence for the owner: what it is, and what to do when it does not work
A station the old list names takes its values from there; any other gets on-demand, 0, "" and its own purpose.
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORGANISM = "apps/core/android/core/src/main/java/com/meridian/core/mind/Organism.java"
RUNS = ("always", "on-demand", "daily", "weekly", "core-open", "dormant")

# old part -> new station, only where the station does the same job
MAP = {
    "core.trust": "core/ledger", "core.reasoner": "core/reasoner", "core.modelgate": "engine/router",
    "model.8080": "engine/moe-world-8080", "model.8081": "engine/gpu-world-8081", "model.8082": "engine/cpu-world-8082",
    "model.8083": "engine/nullcloud-endpoint-8083", "model.8089": "engine/reranker-8089", "core.search": "engine/search-world-8085",
    "core.library": "library/card", "knowledge": "library/pack", "core.arms": "kernel/bandit",
    "core.mining": "kernel/unify", "core.detector": "kernel/detector", "parallel.mining": "fixer/struct",
}


def parts(old):
    s = open(os.path.join(old, ORGANISM), encoding="utf-8").read()
    body = s[s.index("NODES = {"):s.index("EDGES")]
    out = []
    for row in re.findall(r"\{\s*(\".*?\")\s*\},", body):
        f = re.findall(r'"((?:[^"\\]|\\.)*)"', row)
        out.append({"id": f[0], "name": f[1], "kind": f[2], "home": f[3], "runs": f[4], "every_min": int(f[5]), "repair": f[6],
                    "manual": f[7], "depends": [d for d in f[8].split(",") if d], "station": MAP.get(f[0])})
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--old", required=True); ap.add_argument("--apply", action="store_true"); a = ap.parse_args()
    ps = parts(a.old)
    for p in ps:
        if p["runs"] not in RUNS: sys.exit("unknown runs %r in %s" % (p["runs"], p["id"]))
    with open(os.path.join(HERE, "atlas", "organism.json"), "w") as w:
        w.write(json.dumps({"about": "Core's Organism.java (generated from docs/ports.json) at the old repository; station: the new station that does the same job, or null", "parts": ps}, indent=1, ensure_ascii=False) + "\n")
    by_station = {p["station"]: p for p in ps if p["station"]}
    added = 0
    for root, dirs, files in os.walk(HERE):
        parts_ = os.path.relpath(root, HERE).split(os.sep)
        if "station.json" not in files or "build" in parts_[2:] or "found" in parts_: continue
        rel = os.path.relpath(root, HERE)
        if rel.split(os.sep)[0] in ("tools", "atlas", "build") or rel.count(os.sep) != 1: continue
        if rel not in by_station and rel.replace(os.sep, "/") not in by_station and not a.apply: continue
        p = by_station.get(rel.replace(os.sep, "/"))
        f = os.path.join(root, "station.json"); m = json.load(open(f))
        want = {"runs": p["runs"], "every_min": p["every_min"], "repair": p["repair"], "manual": p["manual"]} if p else \
               {"runs": "on-demand", "every_min": 0, "repair": "", "manual": m.get("purpose", "")}
        new = {k: v for k, v in want.items() if k not in m}
        if a.apply and new:
            m.update(new); added += 1
            open(f, "w").write(json.dumps(m, indent=1, ensure_ascii=False) + "\n")
    print("%d parts in the old list; %d have a station; %d without one: %s" % (len(ps), len(by_station), len(ps) - len(by_station),
          ", ".join(p["id"] for p in ps if not p["station"])))
    if a.apply: print("%d station.json given the fields" % added)


if __name__ == "__main__":
    main()
