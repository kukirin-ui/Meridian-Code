# Chat page kit: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. Events run in order in the caller's turn; a slot nobody filled throws, naming it  
   Checked by: node tools/check/test_stations.js front/chat-kit (chatkittest.js)
2. Roles' ports come from the bus's table; embedding models are never chat models  
   Checked by: node tools/check/test_stations.js front/chat-kit (chatkittest.js)

## Its own

1. Chat's model seats must resolve from the generated server/job topology; the Chat judge uses the router's `format` seat, not a copied numeric port or the Fixer/Forge `judge` job.  
   Checked by: `chatkittest.js` and `portcontracttest.js` verify main/helper server-name resolution, judge route resolution and invalid-port refusal.
