#!/usr/bin/env python3
"""lab/labs-runner/script/result.py ID NAME STATUS EVIDENCE DETAIL [LOGFILE]: add one test result to $OUT/results.json.
STATUS is PASS, FAIL, BLOCKED, NOT TESTED or UNKNOWN, as in Labs; the log is cut to 6000 characters."""
import json, os, sys, time
out = os.environ.get("OUT", "out"); os.makedirs(out, exist_ok=True); p = os.path.join(out, "results.json")
d = json.load(open(p)) if os.path.exists(p) else {"schema": 1, "results": []}
log = open(sys.argv[6], errors="replace").read()[-6000:] if len(sys.argv) > 6 and os.path.exists(sys.argv[6]) else ""
d["results"].append({"id": sys.argv[1], "name": sys.argv[2], "status": sys.argv[3], "evidence": sys.argv[4], "detail": sys.argv[5], "log": log, "at": int(time.time() * 1000)})
json.dump(d, open(p, "w"), indent=1)
print("LABS-RESULT %s %s: %s" % (sys.argv[3], sys.argv[1], sys.argv[5]), flush=True)   # readable in the job log too
