# Score card: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. The same input gives the same output: no clock and no randomness unless they are passed in.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. The card says only the run's own numbers (the Index and the model alone, llama.cpp's own speed timings), the chip
   and the model; a number the run does not have is left out; a run without its score makes no card.  
   Checked by: node tools/check/test_stations.js media/score-card (scorecardtest.js)
2. It is drawn by the media painter in the theme's colours and shared only through Android's share sheet; in a browser
   it says sharing works in the app.  
   Checked by: node tools/check/test_stations.js media/score-card (scorecardtest.js)
