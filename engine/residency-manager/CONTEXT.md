# Residency manager

Which world is kept always, started on demand or left to the owner, and when an idle one sleeps.

- Kind: service · state: found · after: world-starter

## Where it is today

- apps/core/android/core/src/main/java/com/meridian/core/work/Residency.java
- apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java (WAKING, wake, wakeWait)
- apps/chat/web/chat.js (fwTable, fwPorts, fwOf, fwState, fwSet, fwIdleScript, IDLE_WATCH, fwWatch, fwAlone, wakeWrite)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Core wakes a world a job needs (Residency.target, wakeScript: real-RAM check, other demand worlds stop first).
- Chat writes each world's start.sh and its idle minutes; ~/.meridian/ports/idle-watch.sh stops a world after its minutes without a request.
- The owner's keep/idle reaches Core inside prm.engine (framework).

## Inputs

jobs, the owner's keep and idle per world

## Outputs

worlds started and stopped
