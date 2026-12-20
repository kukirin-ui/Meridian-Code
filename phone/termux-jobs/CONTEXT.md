# Termux jobs

Every Termux job by number: queued by priority, started when a slot is free, its answer routed back to that job only,
stopped only by its owner or its own time limit.

- Kind: service · state: built · after: - · web after: bus/ports, front/chat-kit, kernel/clock, kernel/page, kernel/text

The phone layer also owns the port-console shell protocol used by Chat's port windows (`web/port-console.js`): per-port command-session scripts, log/build polling scripts and marker parsing. Chat owns the window UI and applies parsed results; it does not construct device shell commands.

    TermuxJobs   submit (a number at once; a full slot is a line), finished (by number; an answer for a job that is not
                 running is dropped), cancel (owner only), tick (each job's own limit), now (what the screen says)
    RunCommand   the RUN_COMMAND extras and the reading of Termux's result, as the old Core had them; deliver() feeds an
                 answer to its job

The old apps had one slot without numbers: a caller read whatever job was in the slot, waited on another caller's job and
at its own limit stopped it (Chat 3.0.39: "exit 143" on loads and the search model; fixed there on 8 Dec with numbers in
JavaScript). Here that cannot happen by construction, and the tests prove it with a fake and with real processes.

    PageJob      the old Chat shell's one job, written in Java from its smali (MainActivity c/h/q/G/H/N, s, t, TermuxResult):
                 the wrap script (cmd.sh, run.sh with pid and code, the apt and dpkg lock handling, the live output over a
                 local socket after the job's token), the trims (24,000 / 40,000), the life of the job (begin, live,
                 timeout after 20 s without a line, stop 130, Termux's result or refusal), the link check (ping) and the
                 page notices; every string word for word (they say "Parallel": the old Chat carried Parallel's text)

src/android: TermuxBridge, the page's MeridianPhone calls from the old Deck (startJob, jobStatus, cancelJob, termuxCheck,
termuxLinked, askTermuxPermission, openTermux, openInTermux, markLinked, termuxBattery) and its Result receiver. It is
compiled with the app shell (no Android SDK here); what it decides is PageJob, tested on the JVM.

The page (web/chat-phone-termux-jobs.js): jobStart sends a job to Core (MeridianJobs.run "termux") whenever Core is
there; the bridge's one slot is used only without Core. A Core job keeps the page's shape: its answer is kept by its own
number as {done, out + "\nexit CODE", code}, and Stop stops it by its Core number. What Core must give back for a termux
job: text = the output, code = the exit code (the old WorkService record).

## Waiting on a job that outlived its page

MeridianJobs.wait(id) follows a job this app started before (Chat reopened while Core still answers) with the same
wait as a new call. run() and http() also take o.id, the caller's own job id, for a caller that keeps its jobs in its
own records (Android Lab).

## Owner-scoped page bridge

- Legacy `startJob/jobStatus/cancelJob` remain available for existing pages, but are restricted to the `legacy` owner and cannot read or cancel a named-owner generation.
- New `startOwnedJob/jobStatusOwned/cancelOwnedJob` bind a generation to a validated page owner and id. A page may only read or cancel its own active generation; a stale handle cannot stop a later app's job.
- Parallel exposes these methods through `ParallelPhone`; Lab uses owner `lab-kit` for the no-Core fallback. Core-backed jobs continue through `MeridianJobs`.

- The no-Core PageJob fallback also has owner-scoped `startOwnedJob`, `jobStatusOwned` and `cancelOwnedJob` methods. They bind each call to a validated owner plus generation id; stale views cannot cancel a later page's process.
- A cancelled one-slot job keeps the slot reserved for a short kill grace period. A new job cannot overlap the Termux kill command even if the old page stops polling.

- The Termux kill script validates that the PID still runs this job's exact `~/.meridian/cmd.sh` before signaling it, walks the full descendant tree, and sends TERM/KILL to the whole owned tree. It will not guess from a stale PID file or kill an unrelated process.
