# Page capabilities: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. A name asked for or handed in is in CAPS (`web/meridian-page.js`); an unknown name throws.
   Checked by: `tools/check/jsdeps.py --check` (literal names); node tools/check/test_stations.js kernel/page (pagetest.js).
2. Only the station CAPS names hands a capability in (`app` = each app's own page or `front/chat-kit`).
   Checked by: `tools/check/jsdeps.py --check`.
3. Every capability asked for is handed in by at least one app.
   Checked by: `tools/check/jsdeps.py --check`.
4. It is loaded first in every app.
   Checked by: `tools/check/pageload.js --check` (a page that asks before it is loaded throws at start-up).
5. A capability is handed in as a getter (a value the owner replaces later is current); a self-test's stubs are undone to what the owner handed in.
   Checked by: node tools/check/test_stations.js kernel/page (pagetest.js).
