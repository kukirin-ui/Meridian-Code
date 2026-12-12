# Media stage: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. An image, a video, a sound, a graphic and a 3D view each come back as code plus the picture the stage shows, and a sentence it does not know is not drawn.  
   Checked by: node tools/test_stations.js media/stage (mediatest.js)
2. It asks Core by the job name media, never by a port or a model file, and it never runs the code it shows.  
   Checked by: node tools/test_stations.js media/stage (mediatest.js)
3. A task is four steps: the task, the knowledge tree, one model job, then the stage. A missing tree or a model that does not answer is written in that step, and the stage still draws only what it knows.  
   Checked by: node tools/test_stations.js media/stage (mediatest.js)
