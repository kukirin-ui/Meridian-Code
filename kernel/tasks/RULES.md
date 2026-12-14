# Tasks: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. Every pool is bounded: at most its threads at once and its line waiting; past both a task is refused with the reason, no new thread  
   Checked by: gradle :kernel:tasks:test (TasksTest growsToItsLimitBeforeTasksWait, theExecutorRefusesWithTheSameReason)
2. A pool grows to its thread limit before a task waits, and idle threads end (core = max, allowCoreThreadTimeOut)  
   Checked by: gradle :kernel:tasks:test (TasksTest growsToItsLimitBeforeTasksWait)
3. One pool per name in a process; its owner stops it when its own life ends, and a stopped pool says so and is made again on next use  
   Checked by: gradle :kernel:tasks:test (TasksTest aStoppedPoolSaysSoAndIsMadeAgainOnNextUse)
4. Each pool counts its peak of busy threads, its longest line and its refusals, so its size is set from use  
   Checked by: gradle :kernel:tasks:test (TasksTest growsToItsLimitBeforeTasksWait); Core's counts in Survival's report (care/survival)
5. Owners that may overlap (two screens of one app) each take a hold; the pool stops only when the last one lets go,
   and a stop gives back the tasks that never ran.  
   Checked by: gradle :kernel:tasks:test (TasksTest anOwnerThatEndsLateDoesNotStopThePoolANewerOneUses, stopGivesBackTheTasksThatNeverRan)
