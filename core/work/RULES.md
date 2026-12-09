# Work: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder.  
   Checked by: tools/check.py.

## Its own

1. Every job ends with a record (done, error or cancelled); a record the port refuses becomes a plain error, never silence.  
   Checked by: WorkRecordTest (aRefusedRecordSaysWhy).
2. A streamed job is read only from the connection that sends its own token; its pid, output and exit code come back.  
   Checked by: TermuxStreamTest.
3. Core opens only family apps, with safe values, and closes only an app it opened that is not on screen.  
   Checked by: WakeCmdTest.
4. The sender of a job is the app Android names on its "who" PendingIntent, not what the job says.  
   Checked by: WorkService.sender (Android; checked on the phone).
