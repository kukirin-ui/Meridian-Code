# Work: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder.  
   Checked by: tools/check/check.py.

## Its own

1. Every job ends with a record (done, error or cancelled); a record the port refuses becomes a plain error, never silence.  
   Checked by: WorkRecordTest (aRefusedRecordSaysWhy).
2. A streamed job is read only from the connection that sends its own token; its pid, output and exit code come back.  
   Checked by: TermuxStreamTest.
2a. A streamed Termux job remembers cancellation even when the request races ahead of the PID event; a request received before launch prevents the script from starting, and a late PID is terminated. Terminal cleanup removes cancellation state so reused IDs do not inherit it.  
   Checked by: TermuxCancellationTest and WorkService station checks.
2b. Stopping an idle model port re-checks IN_USE and marks the port as stopping under the same monitor as request acquisition, runs stop-port outside the monitor so other ports never block, and clears stopping in finally; a request acquiring a stopping port waits cleanly until the stop finishes.  
   Checked by: PortUseTest.
3. Core opens only family apps, with safe values, and closes only an app it opened that is not on screen.  
   Checked by: WakeCmdTest.
4. The sender of a job is the app Android names on its "who" PendingIntent, not what the job says.  
   Checked by: WorkService.sender (Android; checked on the phone).
5. Only Core restarts a port for Turbo (work kind "turbo": on, off, or job "state"): it changes Aurora's port only after Turbo's plan says it fits, says while it restarts that this takes 1 to 4 minutes, and ends with what it set and how long the restart took, or why it did not.  
   Checked by: TurboTest (the plan and the lines); the switch on Core's page: uefitest.js; in Aurora's window: voice/aurora turbotest.js
6. When Core's work service ends, every job still waiting or running ends with an error its page sees, and the service
   stops only if no newer start came in (stopSelfResult with the newest start id).  
   Checked by: WorkJobTest (which jobs are answered, each once); the stop itself: WorkService (Android; checked on the phone).
