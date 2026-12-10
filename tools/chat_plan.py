#!/usr/bin/env python3
"""Writes atlas/CHAT.md: every native bridge method of the old Chat app and every Chat web file, with the station that
owns it and that station's state. Usage: python3 tools/chat_plan.py --old <clean-meridian checkout>"""
import argparse, glob, json, os
from collections import defaultdict
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORDER = ["engine/port-health", "engine/stop-port", "engine/router", "engine/model-catalog", "engine/model-store", "core/secrets", "cloud/platforms",
         "cloud/complete", "agent/turn", "bus/link", "bus/ports", "phone/termux-jobs", "phone/files", "phone/apps", "phone/device-actions",
         "phone/net-switch", "hardware/system", "hardware/battery", "hardware/network", "fetch/fetch-page", "voice/ears", "voice/speak"]
def main():
    a = argparse.ArgumentParser(); a.add_argument("--old", required=True); o = a.parse_args()
    s = json.load(open(os.path.join(ROOT, "atlas/system.json"))); st = {}
    for f in glob.glob(os.path.join(ROOT, "*/*/station.json")): st[os.path.relpath(os.path.dirname(f), ROOT)] = json.load(open(f))["state"]
    deck = open(os.path.join(o.old, "apps/chat/android/smali/com/meridian/shell/MainActivity$Deck.smali")).read()
    names = [b.split("\n", 3)[0].split("(")[0] for b in deck.split(".method public ")[1:] if "JavascriptInterface" in "\n".join(b.split("\n", 3)[:3])]
    where, webwhere = {}, {}
    for m, v in s["modules"].items():
        for k, f in v["functions"].items():
            for x in f.get("methods", []): where[x.replace(" (part)", "")] = m + "/" + k
            for w in f.get("web", []): webwhere.setdefault(w.replace(" (part)", ""), []).append(m + "/" + k)
    # which of them Chat's page really calls: a call .name( in a script index.html loads, or the name in index.html itself
    import re
    idx = open(os.path.join(o.old, "apps/chat/web/index.html"), encoding="utf-8").read()
    loaded = {os.path.basename(x) for x in re.findall(r'src="([^"]+\.js)"', idx)}
    srcs = [open(f, encoding="utf-8", errors="ignore").read() for f in glob.glob(os.path.join(o.old, "apps/chat/web/*.js")) + glob.glob(os.path.join(o.old, "shared/web/*.js")) if os.path.basename(f) in loaded]
    other = r"(?:MeridianPhone|\bP|\bphone)"   # the bridge: window.MeridianPhone, and the names scripts give it (P, phone)
    live = {n for n in names if any(re.search(other + r"\." + n + r"\s*\(", x) for x in srcs) or re.search(other + r"\." + n + r"\s*\(", idx)}
    g = defaultdict(list)
    for n in names: g[where.get(n, "UNPLACED")].append(n if n in live else "~~" + n + "~~")
    L = ["# Chat, end to end", "", "Every native bridge method of the old Chat app (%d, smali MainActivity$Deck), every web file, and the station" % len(names),
         "that owns each with its state. Written by tools/chat_plan.py; do not edit by hand.", "", "## Native bridge methods by station", ""]
    for k in ORDER + [x for x in sorted(g) if x not in ORDER]:
        if k in g: L.append("- [%s] **%s** (%d live of %d): %s" % (st.get(k, "?"), k, sum(1 for x in g[k] if not x.startswith("~~")), len(g[k]), ", ".join(g[k])))
    L.insert(6, "Live: %d of %d." % (len(live), len(names)))
    L += ["", "## Web files by station", ""]
    for w in sorted(glob.glob(os.path.join(o.old, "apps/chat/web/*"))):
        n = os.path.basename(w); own = webwhere.get("chat/web/" + n, ["(not placed)"])
        L.append("- chat/web/%s: %s" % (n, ", ".join("%s [%s]" % (x, st.get(x, "?")) for x in own)))
    L += ["", "## Also", "", "- apps/chat/build-java/com/meridian/chat/CloudGate.java: cloud/platforms + core/secrets",
          "- apps/chat/android: the app shell (apktool smali + build.yml): to Java in front/chat with its build workflow", ""]
    open(os.path.join(ROOT, "atlas/CHAT.md"), "w").write("\n".join(L) + "\n"); print("atlas/CHAT.md: %d methods" % len(names))
if __name__ == "__main__": main()
