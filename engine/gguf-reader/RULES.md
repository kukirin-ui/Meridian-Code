# GGUF reader: rules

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

1. Reads a header as the old Chat reader did, field for field, including headers cut short, one bit wrong or not a model  
   Checked by: GgufTest.sameAsOld (the old functions cut from chat.js unchanged and run in node; 4,000 random headers)
2. Text in a header is decoded as the browser did (a broken sequence is one U+FFFD, a leading BOM dropped)  
   Checked by: GgufTest.textAsTheBrowserDecodedIt (3,000 byte strings decoded by node's TextDecoder)
3. Parameters come from the size label, else the shapes, else the file size and its quant; the first quant named in the file name wins  
   Checked by: GgufTest.sameAsOld, aRealHeaderIsReadAndAWrongFileIsNot
