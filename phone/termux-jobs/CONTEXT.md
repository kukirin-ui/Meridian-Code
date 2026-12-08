# Termux jobs

Every Termux job by number: queued by priority, started when a slot is free, its answer routed back to that job only,
stopped only by its owner or its own time limit.

- Kind: service · state: built · after: -

    TermuxJobs   submit (a number at once; a full slot is a line), finished (by number; an answer for a job that is not
                 running is dropped), cancel (owner only), tick (each job's own limit), now (what the screen says)
    RunCommand   the RUN_COMMAND extras and the reading of Termux's result, as the old Core had them; deliver() feeds an
                 answer to its job

The old apps had one slot without numbers: a caller read whatever job was in the slot, waited on another caller's job and
at its own limit stopped it (Chat 3.0.39: "exit 143" on loads and the search model; fixed there on 8 Dec with numbers in
JavaScript). Here that cannot happen by construction, and the tests prove it with a fake and with real processes.

Not here: the Android adapter (startService with the extras, a PendingIntent carrying the job's number, a receiver that
calls deliver); it is a few lines in the app and comes with the wiring.
