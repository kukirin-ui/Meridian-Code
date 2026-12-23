# Coder: rules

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

1. Gathers without a model first: notes and their check, the map, the files the task points at, the cards, the check before any change.  
   Checked by: node tools/check/test_stations.js agent/coder (codertest.js)
2. Reads and changes only inside the project folder; a path that leaves it is refused.  
   Checked by: codertest.js (nothing outside the project folder is read)
3. An edit must match one place; an edit that breaks the file's syntax is put back by itself; every change can be undone.  
   Checked by: codertest.js (refused edit, put back, Undo all)
4. An edit waits for Allow with its diff, and a command waits, unless the owner chose otherwise.  
   Checked by: codertest.js (the owner decides)
5. finish is accepted only when the project's check passes after the last change.  
   Checked by: codertest.js (finish is refused while the check fails)
6. It names router jobs (agent, judge), never ports or model files; a second model reviews the diff; the outcome goes to Core.  
   Checked by: codertest.js (only jobs are named, the review, the outcome)
7. A reply outside the form is never guessed: three in a row, or the same call five times, stop the run.  
   Checked by: codertest.js (three replies outside the form)
8. When the check fails, each test runs alone and the failing tests' lines are ranked with the family's Ochiai before the model reads anything; with no tests or no failing test it says so.  
   Checked by: codertest.js (the faulty line came first; locate on request)
9. A proven card only when the project's check passed after a change; otherwise no card, and why.  
   Checked by: codertest.js (a proven card; with no check there is no card)
10. A turn's answer never asks for more than the model's context leaves, and never more than MeridianJobs.ANSWER (65536).  
   Checked by: codertest.js (32k and 4k contexts)
11. The library's cards and proven fixes come from knowledge.find only; whether the cards helped is told once, for exactly those the model had read, and only when the check or the reproduction judged its change.  
   Checked by: codertest.js, familytest.js (did the library's cards help)
12. The tools, their fields, the reader of a reply and the grammar come from one description (kernel/model-tools form); a tool that is offered can be called as it is described.  
   Checked by: codertest.js (each of the 20 tools)
13. After a web page's words are in a run, a command the model asks for waits for the owner in every mode; the card says why.  
   Checked by: sharedtoolstest.js
