# Residency manager

Which world is kept always, started on demand or left to the owner, and when an idle one sleeps.

- Kind: service · state: built · after: router, kernel/json (it wakes a world with the start.sh world-starter wrote: a file, not code, so world-starter comes after it)

src/main/java/meridian/engine/residency/:
- Residency.java: the old Core Residency. keep, idle, wakeable, target(job) (the server to start), portOf, wakeScript(port)
  (the Termux script: start.sh when there is RAM for the model, else stop other demand servers first).
- Wake.java: the old WorkService.wakeWait as plain steps: claim(port) starts a port once; step() is one look while
  waiting (STARTED, NEVER after 45 s unseen, TOO_LONG after 240 s, CANCELLED).
- Sleep.java and src/main/resources/.../idle-watch.sh: the old Chat idle watcher, word for word but its header line;
  writeAll() writes it and every server's idle minutes, launch() is the line a start ends with.

Changes from the old code, each on purpose:
1. Chat had its own copy of the idle rule (an idle of 999 became 720 there, while Core fell back to the table). Now one
   rule, Core's: an idle outside 0-720 means the table's minutes.
2. A cancelled job stops waiting at once (the old loop could still report "started" after a cancel).
3. The reranker's (8089) idle minutes came from 8086's settings in Chat; that belongs to search-index and is not here.

golden/run.sh records the old Residency's answers (with ModelGate, ModelRoles, WorkUrls, PortRules, Ports, unchanged).
