# Test database

A real SQLite with FTS5 for the JVM tests of every station that keeps data in Core's Mind database (library/mind's Db):
Python's sqlite3 in a child process, one JSON line per statement; whole numbers travel as text so a 64-bit SimHash stays
exact. Stations list it under test_with (build.gradle: their tests only; never packed in an app, "apk": false).

- Kind: store · state: built · after: library/mind, kernel/json

It was three copies (library/mind, engine/proven-settings, engine/bench-runner tests); now one.
