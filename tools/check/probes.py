#!/usr/bin/env python3
"""Every part that can break has a probe for the Board (care/pulse): a class that looks at reality and reports its facts.

    python3 tools/check/probes.py --check   a probe is a real class of its station; no breakable station is without one
                                            unless it is on the waiting list, and the list only shrinks
    python3 tools/check/probes.py --list    write the waiting list again (only to take stations off it)

A station names its probe in station.json ("probe": the class). The class lives in the station's own code, implements
meridian.checks.pulse.Probe, says the station's id as its owner, and the station waits for kernel/facts,
where Probe and Fact live, or for care/pulse, which has them ("after").
Breakable = kind service, store or endpoint. The waiting list is care/pulse/conf/no-probe-yet.json.
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WAITING = os.path.join(ROOT, "care", "pulse", "conf", "no-probe-yet.json")
BREAKABLE = ("service", "store", "endpoint")
NOT_ITSELF = ("care/pulse",)


def stations():
    out = {}
    for f in sorted(glob.glob(os.path.join(ROOT, "*", "*", "station.json"))):
        d = json.load(open(f, encoding="utf-8"))
        sid = os.path.relpath(os.path.dirname(f), ROOT).replace(os.sep, "/")
        out[sid] = d
    return out


def problems(st):
    errs, needs = [], []
    for sid, d in st.items():
        p = d.get("probe", "")
        if p:
            rel = p.replace(".", "/") + ".java"
            found = [os.path.join(ROOT, sid, part, rel) for part in ("src/android/java", "src/main/java") if os.path.isfile(os.path.join(ROOT, sid, part, rel))]
            if not found:
                errs.append(sid + ": its probe " + p + " is not a class of this station (src/android/java or src/main/java)")
                continue
            text = open(found[0], encoding="utf-8").read()
            if not re.search(r"\bimplements\s+(meridian\.core\.board\.)?Probe\b", text):
                errs.append(sid + ": " + p + " does not implement meridian.checks.pulse.Probe")
            if not re.search(r'owner\(\)\s*\{\s*return\s*"' + re.escape(sid) + '"', text):
                errs.append(sid + ": " + p + " must say owner() is \"" + sid + "\"")
            if not {"kernel/facts", "care/pulse"} & set(d.get("after") or []):
                errs.append(sid + ": it has a probe, so it waits for kernel/facts (\"after\")")
        elif d.get("kind") in BREAKABLE and sid not in NOT_ITSELF:
            needs.append(sid)
    return errs, sorted(needs)


def main():
    st = stations()
    errs, needs = problems(st)
    if "--list" in sys.argv:
        old = json.load(open(WAITING, encoding="utf-8"))["stations"] if os.path.exists(WAITING) else None
        if old is not None:
            new = [s for s in needs if s not in old]
            if new:
                sys.exit("not written: these stations are new and need a probe, not a place on the list: " + ", ".join(new))
        doc = {"_doc": "Stations that can break and have no probe for the Board yet. Only ever shrinks: a station gets its probe "
                       "and leaves the list (python3 tools/check/probes.py --list). A new station never joins it.",
               "stations": needs}
        os.makedirs(os.path.dirname(WAITING), exist_ok=True)
        open(WAITING, "w", encoding="utf-8").write(json.dumps(doc, indent=1) + "\n")
        print("probes: %d stations still wait for a probe" % len(needs))
        return
    listed = json.load(open(WAITING, encoding="utf-8"))["stations"] if os.path.exists(WAITING) else []
    for s in needs:
        if s not in listed: errs.append(s + ": it can break and has no probe for the Board (station.json \"probe\"); see care/pulse/CONTEXT.md")
    for s in listed:
        if s not in st: errs.append(s + " is on the probe waiting list and is no station: python3 tools/check/probes.py --list")
        elif s not in needs: errs.append(s + " has its probe (or cannot break): take it off the waiting list with python3 tools/check/probes.py --list")
    if errs:
        print("probes:\n  " + "\n  ".join(errs)); sys.exit(1)
    with_probe = sum(1 for d in st.values() if d.get("probe"))
    print("probes: %d stations have one, %d still wait" % (with_probe, len(listed)))


if __name__ == "__main__":
    main()
