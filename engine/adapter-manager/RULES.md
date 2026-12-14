# Adapter manager: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. A request names every adapter the server lists: the job's at 1, all others at 0; never none, so none runs at 1 by accident  
   Checked by: node tools/check/test_stations.js engine/adapter-manager (adapterstest.js)
2. A failed read uses the last list that server gave; a server not on this phone is never asked  
   Checked by: node tools/check/test_stations.js engine/adapter-manager (adapterstest.js)
3. The adapters fit Qwen3.5-4B only; a language, a file name or a question gets its adapter (llama.cpp is a project, not a C++ file)  
   Checked by: node tools/check/test_stations.js engine/adapter-manager (adapterstest.js)
