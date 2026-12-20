# Android

Android Lab: android.

- Kind: service · state: built · after: - · web after: bus/ports, core/secrets, engine/router, fixer/flow, kernel/page, library/learn-gate, library/mind, library/pack, library/search, phone/termux-jobs, voice/aurora

## Host jobs

A host job, a run and a workspace reset start through MeridianJobs.run("termux") under the Lab's own job id, so its
sessions and runs keep that id. When the job ends the Lab reads its record at once. The monitor's subscription and
refreshJob/refreshRun only read tlm.work.<app>: sessions and runs outlive the page, and a job may end while Parallel is closed.
