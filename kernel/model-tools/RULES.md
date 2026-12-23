# Model tools: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. A tool call is checked against its schema before it runs; a wrong call is refused with the reason  
   Checked by: node tools/check/test_stations.js kernel (tool-schema-validation.js)
2. The phone comes first: a model's look_up searches this phone's library, and the web is asked only when the library has nothing or the model has read its answer to that question, and only by the owner's switches. Each answer says where it is from  
   Checked by: engine/answer/test/toolturntest.js
3. After words from a page or a file are in a turn, nothing that acts on the phone starts by itself  
   Checked by: engine/answer/test/toolturntest.js
4. A tool that changes something is a block with its holds, never run by the tool list itself; arithmetic is read by its own grammar and never run as code  
   Checked by: tool-schema-validation.js, engine/answer/test/toolturntest.js
5. A tool for a model is described once, here, for Chat (JSON) and for work on a project (text); no station keeps a list of its own for the same tools  
   Checked by: agent/coder/test/codertest.js, engine/answer/test/toolturntest.js
