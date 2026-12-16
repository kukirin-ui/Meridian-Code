# Gaming: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python and page dependencies: python3 tools/check/check.py --check.
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Gaming's page starts without an error  
   Checked by: tools/check/pageload.js --check gaming
2. Gaming builds into its APK with its stations (bench, speed, bubble, network)  
   Checked locally by: sh tools/build/build-app.sh gaming ~/mapk, followed by APK package/assets inspection. Device installation and permission flows require the Android device.
3. Gaming reads the phone from Core first: the chip and GPU from Core's profile, memory, swap and the GPU clock from Core's readings while fresh; its own reader only for what Core does not publish and when Core is not there. Each value says where it came from.  
   Checked by: node tools/check/test_stations.js front/gaming (corefirsttest.js)
