# Files: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java Gradle dependencies and tools/check/check.py.
2. Keeps its own files only in its own folder: conf/, data/, log/ here; phone-side persistent data remains under the app's approved storage.
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.
4. Lifecycle-owned work is stopped when its owner is destroyed.

## Its own

1. Nothing outside the Termux home is touched: a path with "..", a line break, NUL, or outside $HOME is refused with the old words.  
   Checked by: HomeFilesTest.onlyPathsInsideTheHome.
2. The commands are the old shell's, word for word: a list with folders marked, text only (exit 2 for binary), the first 200 KB of a larger file (exit 3), any text written exactly as given.  
   Checked by: HomeFilesTest.writeListReadAndMakeInBash.
3. An attachment, picked or shared to Chat, is read up to 10 MiB and given to the page as an attach-picked event. Oversized input is rejected after at most one byte beyond the limit; the bridge does not buffer the full oversized provider stream.  
   Checked by: `node tools/check/test_stations.js phone/files` (`files-bridge-test.js`).
4. Attachment work uses a bounded queue. close() closes the active provider stream, interrupts queued work, and suppresses main-thread callbacks after teardown. Provider exception text is sanitized before it reaches the page; the owning Chat shell invokes close().  
   Checked by: `files-bridge-test.js`; Android lifecycle/device test remains required.
5. A picture is picked with Android's photo picker on Android 13+ (no storage permission; only the picture picked can be read), else the file picker; no app asks for broad storage permissions.  
   Checked by: manifest source checks and Android picker/device test.
