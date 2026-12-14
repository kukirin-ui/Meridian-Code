# Files: rules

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

1. Nothing outside the Termux home is touched: a path with "..", a line break, NUL, or outside $HOME is refused with
   the old words.  
   Checked by: HomeFilesTest.onlyPathsInsideTheHome.
2. The commands are the old shell's, word for word: a list with folders marked, text only (exit 2 for binary), the first
   200 KB of a larger file (exit 3), any text written exactly as given.  
   Checked by: HomeFilesTest.writeListReadAndMakeInBash.
3. An attachment, picked or shared to Chat, is read up to 10 MB and given to the page as an attach-picked event.  
   Checked by: FilesBridge (src/android, compiled with the app shell; no JVM test); front/chat sharetest.js for the shared path.
4. A picture is picked with Android's photo picker on Android 13+ (no storage permission; only the picture picked can be
   read), else the file picker; no app asks for broad storage permissions.  
   Checked by: node tools/check/test_stations.js front/chat (sharetest.js: the manifests ask for no storage permission; the
   picker itself is src/android, no JVM test)
