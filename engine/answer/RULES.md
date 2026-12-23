# Ask a model: rules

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

1. Nothing is kept between two asks: a model travels as facts the asker hands back  
   Checked by: engine/answer/test/answertest.js
2. The scale decides before a model is asked; a model never judges its own answer  
   Checked by: engine/answer/test/answertest.js, native/learning difficulty tests
3. A model the owner locked is never swapped for another one  
   Checked by: engine/answer/test/answertest.js
4. A stronger model that fails never replaces an answer that is already here  
   Checked by: front/chat/test/livetest.js
5. A model that asks for tools gets their answers in the same turn, at most six rounds and four calls each; every call is a step of the turn's run, so the live diagram shows it. A call that is wrong goes back to the model with what is wrong  
   Checked by: test/toolturntest.js
6. Only a model that was measured gets tools: Model Lab's test, else three questions of its own after its first answer, which wait while the owner writes  
   Checked by: test/toolturntest.js
