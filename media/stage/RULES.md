# Media stage: rules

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

1. An image, a video, a sound, a graphic and a 3D view each come back as code plus the picture the stage shows, and a sentence it does not know is not drawn.  
   Checked by: node tools/check/test_stations.js media/stage (mediatest.js)
2. It asks Core through MeridianJobs by the job name media, never by a port or a model file. JavaScript is loaded and run by Code's Sandbox. A failure is repaired there. A clean SVG is checked and may be shown.  
   Checked by: node tools/check/test_stations.js media/stage (mediatest.js)
3. The knowledge tree gives the model the card text, sized for the model. A check that passes is an outcome and a learned card. A check that fails is an outcome and no card.  
   Checked by: node tools/check/test_stations.js media/stage (mediatest.js)
4. A scene the renderer cannot paint as given goes back to the model once with the renderer's words; the second scene is used only when it paints cleanly, and the Repair step says which. The stage's own marks are painted by MeridianRender (no second encoder or painter).  
   Checked by: node tools/check/test_stations.js media/stage (mediatest.js: the repair round; the marks' pixels)

5. media.make hands over only what was made: a checked result with its evidence and what was used, or not-made with the reason; bounded; Stop ends the model's job.  
   Checked by: node tools/check/test_stations.js media/stage (makeasktest.js)

## Its own

1. Model-backed Solve and Ask must expose Stop by capturing the Core job id and delegating cancellation to `MeridianJobs.cancel`; never create a Media-specific scheduler or cancellation registry.  
   Checked by: `node tools/check/test_stations.js media/stage` (Stop wiring and shared job delegation assertions).
