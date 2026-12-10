#!/usr/bin/env python3
"""Cuts the pure members out of the old Maintenance.java, unchanged, into OldMaint.java (package com.meridian.core.mind)."""
import os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "tools"))
from harvest import find_c_like
old, out = sys.argv[1], sys.argv[2]
s = open(os.path.join(old, "apps/core/android/core/src/main/java/com/meridian/core/mind/Maintenance.java"), encoding="utf-8").read()
parts = []
for name in ("READ", "MAX_AUTO_PER_DAY", "Finding", "autoAllowed", "summary", "repairScore", "beatFindings", "stillShown", "FIX_TEXT",
             "STILL_LOADING", "OFF", "stepOf", "searchVerdict", "plainWhy"):
    r = find_c_like(s, name, java=True)
    if not r: sys.exit("not found: " + name)
    parts.append(s[r[0]:r[1]])
m = re.search(r"(?ms)^    static \{\n        FIX_TEXT\.put.*?^    \}\n", s)
parts.append(m.group(0))
text = "package com.meridian.core.mind;\n\nimport org.json.JSONArray;\nimport org.json.JSONObject;\nimport java.util.ArrayList;\nimport java.util.List;\n\n" \
       "/** The pure members of Clean-Meridian's Maintenance.java, cut out unchanged by golden/make_old.py. */\nfinal class OldMaint {\n" + "\n".join(parts) + "\n}\n"
open(out, "w").write(text)
