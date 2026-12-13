# Android

Android Lab: android.

- Kind: service · state: planned · after: -

## Host jobs

A host job, a run and a workspace reset start through MeridianJobs.run("termux") under the Lab's own job id, so its
sessions and runs keep that id. When the job ends the Lab reads its record at once. The monitor's subscription and
refreshJob/refreshRun only read tlm.work.<app>: sessions and runs outlive the page, and a job may end while Parallel is closed.
