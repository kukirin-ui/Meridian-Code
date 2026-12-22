# Gaming: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `station.json`.  
   Checked by: `python3 tools/check/check.py --check` and Gradle's declared station dependencies.
2. Keeps its own implementation and persistent state in its station; shared capabilities are called through their declared owner.  
   Checked by: `python3 tools/check/check.py --check`; device-side storage behavior still requires Android validation.
3. Behavior changes include regression tests with the owning station.  
   Checked by: `node tools/check/test_stations.js front/gaming` and `gradle :front:gaming:test`.
4. The app does not claim device/runtime validation from static checks.  
   Checked by: the completion report records actual local checks separately from physical-device validation.

## Its own

1. Gaming's page starts without an error.  
   Checked by: `node tools/check/pageload.js --check gaming`.
2. Gaming builds with its declared stations into an unsigned APK.  
   Checked by: `sh tools/build/build-app.sh gaming ~/mapk` when the Android SDK build tools and required dependencies are available, followed by APK package/assets inspection. Hosted CI must not be used or required.
3. With Core connected, Gaming consumes fresh Core phone readings first and does not start a duplicate local reader. Standalone mode may use the shared `PhoneRead` implementation.  
   Checked by: `node tools/check/test_stations.js front/gaming` (`corefirsttest.js`).
4. Foreground tracking retains a resumed activity until its pause/stop event, and a persisted profile is restored after a watcher restart or game transition. A failed restore must not discard the owner's saved settings or overwrite them with another profile.  
   Checked by: `gradle :front:gaming:test` (`UsageForegroundStateTest`, `ProfileWatchStateTest`, `GameModeSnapshotTest`) plus Android permission/lifecycle validation.
5. A stopped speed test cannot publish a stale result or overlap a still-running HTTP worker.  
   Checked by: `gradle :front:gaming:test` (`SpeedRunGateTest`). The shared `hardware/net-speed` cancellation owner disconnects the active HTTP request; `SpeedRunGate` still prevents stale publication and overlapping workers.
6. FPS caps and FPS measurements are distinct. A profile cap must never be displayed as measured live FPS.  
   Checked by source/provenance review; actual FPS measurement requires a supported device data source and physical-device evidence.
7. The picture of memory, heat and clocks (Hardware page) is drawn only from the page's own readings; what the phone does not
   give is left out and said. Work that changes the phone or measures it is a run on the work steps, with Core's reason when it
   was refused.  
   Checked by: node tools/check/test_stations.js front/gaming (picturetest.js)
