# Termux jobs: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. An answer goes only to the job whose number it carries; an answer for a job that is not running is dropped.  
   Checked by: TermuxJobsTest.anAnswerGoesOnlyToItsOwnJobAndALimitStopsOnlyItsOwn, RunCommandTest.anAnswerReachesOnlyItsJob.
2. A time limit stops only its own job.  
   Checked by: TermuxJobsTest.aJobPastItsOwnLimitIsStoppedAndTheNextStarts, RealShellTest.
3. Only a job's owner can stop it.  
   Checked by: TermuxJobsTest.onlyTheOwnerStopsAJob.
4. A full slot is a line, not an error: higher priority first, then oldest; past the line's limit a job is refused with why.  
   Checked by: TermuxJobsTest.aFullSlotIsALineNotAnError, slotsLimitsAndRefusals.
5. The extras sent to Termux and the reading of its answer are the old Core's.  
   Checked by: RunCommandTest.
6. The old Chat shell's job keeps its behaviour and its words: the wrap script, the trims, the 20 s start limit, stop
   with 130, Termux's refusal and the live output only after the job's token.  
   Checked by: PageJobTest (the script run in bash, the live socket, the kill script on real processes).
7. With Core installed every page job goes to Core; the bridge's one slot only without Core.  
   Checked by: web/chat-phone-termux-jobs.js jobStart (tools/check_chatjs_load.js loads it; no page test yet).
8. The family's answer ceiling is MeridianJobs.ANSWER (65536 tokens) and MeridianJobs.cap never asks for more; MeridianJobs.words gives an answer's words without the model's thinking.  
   Checked by: node tools/check/test_stations.js phone/termux-jobs (jobstest.js)

9. The optional owner-scoped page bridge must bind status and cancellation to both owner and generation; stale/foreign ids cannot cancel another page's job.  
   Checked by: `PageJobTest.ownerScopedJobsCannotBeStoppedByAnotherPage`, `aLaterGenerationCannotBeStoppedByAStaleOwnerHandle`, and `ownerNamesAreRestricted`.

10. A cancelled TermuxBridge PageJob must keep its one-slot lock through the kill grace period; new starts may reuse the slot only after `releaseIfReady`.  
   Checked by: `PageJobTest.cancelledOneSlotWaitsForKillGraceBeforeReuse`.

11. Termux cancellation must validate the owned command path and terminate descendants, not only the wrapper PID; stale PID files must not kill unrelated processes.  
   Checked by: `PageJobTest.theKillScriptStopsTheOwnedProcessTreeAndRejectsStalePidFiles`.
