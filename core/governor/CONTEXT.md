# Governor

Who gets the phone: every heavy job (a model, a build, a download, indexing, upkeep, Aurora's microphone) asks first and gets yes, wait (why) or no (why). It knows RAM, the big cores, the GPU, heat, battery, the network and the microphone; a higher job may pause a lower one that can pause, and nothing is killed half-way.

- Kind: service · state: built · after: kernel/json, core/board, bus/ports

## How it decides (meridian.core.governor.Governor, pure, GovernorTest)

Built like a cluster scheduler (Kubernetes' priority and preemption), sized to one phone.

- Ranks, most important first: what the owner is doing now, Aurora, a model answering, a game in front, a build or test,
  a download, indexing, upkeep. Waiting jobs are served by rank, then by how long they waited.
- RAM: up to 85 % of the phone is shared; what other apps use is taken off. The big cores are counted. The GPU and the
  microphone have one holder at a time.
- A job that does not fit may pause lower-ranked jobs that can pause (download, indexing, upkeep), the lowest and newest
  first, never a job ranked as high and never one that cannot pause (a build is never stopped half-way).
- A job that can never fit (more RAM than the phone can give) is refused with that sentence.
- Heat (the battery's temperature): from 45 °C builds, indexing and upkeep wait; from 52 °C models wait too (the owner's
  own action and Aurora still run). A low battery (under 15 %, not charging) holds back heavy work and downloads. A job
  that needs the network waits for Wi-Fi unless it may use mobile data.
- A share may end by itself after its time; released shares grant the waiting jobs that now fit.

## On the phone

`CoreGovernor` reads the phone when it decides (ActivityManager memory, the battery broadcast, the active network), so
there is no loop and nothing is stale. Its facts are on the Board (`core/governor:share`, one per job). The page asks
`gov.state`.

## Not yet

The heavy jobs do not ask yet: model starts, Termux builds, downloads, indexing, upkeep and Aurora's microphone move onto
`CoreGovernor.ask` one by one. The existing Memory guard, Rhythm, Care and Residency manager become its inputs.
