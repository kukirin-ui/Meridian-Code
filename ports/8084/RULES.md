# Port 8084, the embedded model: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Starts and stops only through its run script, and declares the RAM it needs and its limit before it starts.  
   Checked by: os/ budget check before start (not built yet).

## Its own

1. Its configuration (conf/port.json, conf/preset.env) matches the port topology.  
   Checked by: tools/gen/genports.py --check (tools/check/check.py)
2. Core starts it only through engine/residency-manager (it fits it in RAM first) and engine/start-port, from its own preset and its own build.  
   Checked by: gradle :engine:residency-manager:test, :engine:start-port:test (StartPortTest)
3. When it runs, the embedding port answers /health.  
   Checked by: ports/8084/check alive (on the phone)
