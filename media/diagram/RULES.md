# Diagram: rules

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

1. A missing entity, arrow, time, order, parent, field or class is not filled in. A data flow that is not `flows`, a lifecycle with no order, an ERD relation with no kind, and a class line that is not `extends` or `implements`, are not drawn.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js)
2. An import is "from the source". It is never called a run, and a name that is not in the file list is not an arrow. A class base that is not one class in the files is not called an import.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js)
3. The same facts land in the same places. The picture, when one is made, is the media painter's. A steps run is drawn only from the times it already has: an open step is not given an end, and the clock is not read here. Work lines keep the order they were written and gain no times.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js)
4. A diagram past the painter's mark budget is still shown. The picture is cut by that budget and the note names the cut. A label is not shortened to twelve letters.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js)
5. The picture is the layout's own size, with a 10-pixel margin. It is shrunk only when a side would pass the painter's 2048 pixels, and then the whole diagram still fits. A wide diagram gives a wide picture, not a squeezed square.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js: "a wide diagram's picture is its layout's size", "past 2048 a side the picture is shrunk to fit")
6. The diagram view's Share sends the painter's picture as a PNG named after the diagram through Android's share sheet;
   an empty diagram is not shared, and in a browser it says sharing works in the app.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js)
7. A run's ladder says only what the run recorded: a try is passed or failed by its own words, a verdict it carries, or the
   order the ladder has (it stops at the first pass); a step that works is running only while the caller gives the time.  
   Checked by: node tools/check/test_stations.js front/steps (laddertest.js)
8. No letter is under 11 px at the start, a phone's width is never passed by a run or the system map, colours come only from
   the theme's variables, and nothing moves with motion off.  
   Checked by: node tools/check/test_stations.js media/diagram (diagramtest.js: sizes); review in a real browser
9. A Mermaid block is drawn whole or not at all: a line that is not known refuses it with the line's number, and nothing of a
   block runs as HTML or as a link.  
   Checked by: node tools/check/test_stations.js media/diagram (mermaidtest.js)
