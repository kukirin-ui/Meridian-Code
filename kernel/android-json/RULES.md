# Android JSON for the JVM: rules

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

1. Behaves as Android's org.json where the phone code depends on it: insertion order, "/" escaped, whole doubles
   written as integers, the lenient reader (comments, single quotes, = and =>), optString of null is "null".  
   Checked by: AndroidJsonTest.
2. Never packed into an app: stations name it under "jvm_only" (compileOnly and testImplementation), and its
   station.json says "apk": false.  
   Checked by: build.gradle (jvm_only) and the app build (tools/build/build-chat.sh skips "apk": false).
