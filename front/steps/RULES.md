# Work steps: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Shows readings and sends commands; holds no logic of its own.  
   Checked by: review (no tool).

## Its own

1. A run has steps; each step has a kind (model, tool, check, file, search, Core, note), a start, an end and its words. A run's end closes a step still open as "did not finish", never as passed.  
   Checked by: node tools/check/test_stations.js front/steps (stepstest.js)
2. A call through MeridianJobs is a step of the run that is working on the page only when exactly one run works, so a call never lands in the wrong run; `steps: false` keeps a call out.  
   Checked by: node tools/check/test_stations.js front/steps (stepstest.js)
3. A model step names Core's job, the port Core chose and why, and the time; a failed call says Core's reason.  
   Checked by: node tools/check/test_stations.js front/steps (stepstest.js)
4. The sheet shows what happened and invents nothing: words are escaped, a page with no run says so, and the steps stay in the page (nothing kept on the phone, nothing sent).  
   Checked by: node tools/check/test_stations.js front/steps (stepstest.js)
5. One sheet for the family: the Fixer, the Lab, Code on request, the Coder and Media say their steps here and draw no window of their own for it. The Diagram button on this sheet draws the run already listed and invents no end time. Colours come only from the theme's variables.  
   Checked by: review; node tools/check/test_stations.js front/steps (stepstest.js); node tools/check/pageload.js chat --check and parallel --check (the sheet loads in both)
6. The sheet's Share sends the open run as plain text (the engine and task, how it ended, each step with its kind and
   time, and a failed step's reason) through Android's share sheet; in a browser it says sharing works in the app.  
   Checked by: node tools/check/test_stations.js front/steps (sharetest.js)
7. The newest run goes to Android as it changes (front/shell RunNotice), which shows it as a progress notification only
   while the app is not on screen: the engine and task, the step now, a bar when the engine said how many steps
   (total), Stop when the engine handed its own stop (onStop), and how it ended. The first run on the phone asks once,
   after one sentence why (Android 13+).  
   Checked by: node tools/check/test_stations.js front/steps (noticetest.js)
8. A tap on the pill is felt as a light tap, a run's end as a confirm (done) or a reject (failed), through the app's phone
   bridge; Android's own touch-feedback setting decides whether it is felt.  
   Checked by: node tools/check/test_stations.js front/steps (haptictest.js)
9. A run that is a part of another says so (parent, holds); while it works it is the run that works. A quiet run is not on
   the pill, in a notification or in the family's log, and only the last few are kept. An engine that is asked is a step of
   the one run that works, never with what was asked.  
   Checked by: node tools/check/test_stations.js front/steps (laddertest.js)
10. The way of a run (meridian-route.js) opens by itself when a wait begins, never over somebody who types, shows only the places the run
   has been to and what each gave, gives every other running work its line, and folds at a touch elsewhere.  
   Checked by: node tools/check/test_stations.js front/steps (routetest.js)
