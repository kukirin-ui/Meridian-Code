# Test database: rules

## Its own

1. Only tests use it: every station names it under test_with, never under after, and it is never packed in an app.  
   Checked by: tools/build/chat_sources.py and the app builds skip stations with "apk": false.
2. A real SQLite with FTS5 behind the Mind's Db interface: the same SQL as on the phone.  
   Checked by: the tests of the stations that use it (gradle :library:mind:test, :bus:ports:test, :library:fixes:test, ...)
