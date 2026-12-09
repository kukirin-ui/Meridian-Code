# Test database: rules

1. Only tests use it: every station names it under test_with, never under after, and it is never packed in an app.  
   Checked by: tools/chat_sources.py and the app builds skip stations with "apk": false.
