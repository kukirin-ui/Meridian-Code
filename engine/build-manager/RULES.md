# Build manager: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. A build configuration with a non-https repository, shell characters in a ref or flags, or impossible combinations is refused with the reason  
   Checked by: node tools/check/test_stations.js engine/build-manager (tweakstest.js)
2. The cmake arguments and the build script come from the configuration; the result lands in ~/.meridian/bin  
   Checked by: node tools/check/test_stations.js engine/build-manager (tweakstest.js)
3. Tweaks' measured S26 preset is the SoC file's (hardware/cpu-clusters), never a second copy  
   Checked by: node tools/check/test_stations.js engine/build-manager (tweakstest.js); hardware/cpu-clusters SocPresetsTest.aDeviceFactIsInOneFileOnly


## Runtime environment writes

A driver/environment apply is successful only when \`termuxRun\` finished without loss, the final shell exit status is 0, and no \`NODRIVER\`/\`NOLOADER\` marker was returned. Never clear \`envDirty\` on a failed or incomplete Termux job. Keep optional diagnostics non-fatal after the environment file has been written.
