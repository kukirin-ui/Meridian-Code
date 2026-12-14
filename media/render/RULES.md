# Media render: rules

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

1. A scene becomes pixels, frames, a lit solid, an SVG and a WAV, and an operation it does not know is named and not drawn.  
   Checked by: node tools/check/test_stations.js media/render (rendertest.js)
2. The same scene is the same picture. It does not use the clock, the network, or a model.  
   Checked by: node tools/check/test_stations.js media/render (rendertest.js)
3. Width and height stay within 8 and 2048. A picture is cut to the 96 MB budget, frames first and then size, and the note names the cut. At most 1024 marks are drawn; the rest are named. Letters use the page canvas when it exists, and the built-in capitals when it does not, and the note says which.  
   Checked by: node tools/check/test_stations.js media/render (rendertest.js)
4. A text's size is its letters' height in px, 8 to 160 (12 when not given): the page canvas draws it in the theme's
   font, the built-in capitals scale by whole steps, and the SVG gives the same size.  
   Checked by: node tools/check/test_stations.js media/render (rendertest.js)
