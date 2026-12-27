# Residency manager

Which world is kept always, started on demand or left to the owner, and when an idle one sleeps.

- Kind: service · state: built · after: router, kernel/json, fit, start-port, port-preset, gguf-reader · web after: stop-port, front/chat-kit, kernel/page
  engine/start-port's script from the port's own preset)

src/main/java/meridian/engine/residency/:
- Residency.java: the old Core Residency. keep, idle, wakeable, target(job) (the server to start), portOf, wakeScript(port, engine, fit)
  (the Termux script: decides again with engine/fit's decide.sh at that moment, stops other demand servers when it is not
  FIT, then starts with start-port from ~/.meridian/ports/PORT/preset.env; READY, UP, NOWAKE, UNKNOWN, TIGHT, NOFIT, STOPPED).
- PortFit.java: the wake's Fit for one port: factsScript(port) prints the port's preset, its model's size and header in
  Termux; fit(output, availMb, policy) is the one Fit (engine/fit) for the run start.sh really makes (context, KV cache
  type, speculative decoding, the GPU's share from NGL, --no-mmap, --mlock, and the --cpu-moe start.sh adds to a MoE).
- Wake.java: the old WorkService.wakeWait as plain steps: claim(port) starts a port once; step() is one look while
  waiting (STARTED, NEVER after 45 s unseen, TOO_LONG after 240 s, CANCELLED).
- Idle sleep: wakeScript writes the port's idle minutes to ~/.meridian/ports/PORT/idle; the port's keeper (engine/start-port,
  meridian-hold) reads them and stops a server that did nothing for that long. What counts as work is the server's own
  /slots (a slot at work, or a new id_task). Until 2026-12-22 a separate watcher (Sleep.java, idle-watch.sh) counted
  "POST /" lines in the log; no start launched it any more, and llama-server no longer logs its requests.
- wakeScript(..., fresh): the owner changed the port's preset, so a server that answers with something else is replaced;
  without fresh a server that answers is left alone. Chat's load and Core › Models's change use fresh.

Changes from the old code, each on purpose:
1. Chat had its own copy of the idle rule (an idle of 999 became 720 there, while Core fell back to the table). Now one
   rule, Core's: an idle outside 0-720 means the table's minutes.
2. A cancelled job stops waiting at once (the old loop could still report "started" after a cancel).
3. The wake no longer judges memory itself (2026-12-08). The old rule, 1.2 x the file + 400 MB for every model, refused
   a mapped MoE that runs (the owner's 8080 on 2026-12-07), and it counted RAM Plus as room. Now the wake takes the one
   Fit (engine/fit): the same answer the screen shows; it starts only on FIT (TIGHT when the owner allows it), never on
   UNKNOWN; free virtual RAM makes the margin smaller (engine/fit), never the need. The interim 3,072 MB cap for a mapped MoE is gone with the old rule.
4. The reranker's idle minutes used to be copied from the search index's settings in Chat; that belongs to search-index and is not here.

golden/run.sh records the old Residency's answers (with ModelGate, ModelRoles, WorkUrls, PortRules, Ports, unchanged).

## Aurora's Turbo

Turbo.java decides Turbo for the port Aurora's job routes to now: THREADS and CORES become the ones the model is fastest on (the optimizer, native/tune: measured here, else published for the chip, else the big cores), NGL
99, and CTX the largest of 65,536, 49,152, 32,768, 24,576, 16,384, 12,288, 8,192 and 4,096 (never below the preset's own)
that the one Fit allows, with the memory the running server holds counted as free for its restart. It writes the Termux
lines: the preset's own values are kept in ~/.meridian/state/engine-residency-manager/turbo-PORT.env, each key goes
through engine/port-preset's change.sh, and the port is stopped so Core starts it again. Off puts the kept values back.
Core's WorkService (kind "turbo") runs them and restarts the port; Core › Aurora and Aurora's window have the switch.

