# Router

Picks the world for each job by the table, health and load; apps never pick a port.

- Kind: service · state: built · after: kernel/json, library/model-context, library/learn-gate, engine/speed-predictor, engine/fit, care/pulse, kernel/rust · web after: stop-port, front/chat-kit, kernel/page

src/main/java/meridian/engine/router/:
- Table.java: reads the table built from conf/jobs.json and the ports (ports/*/conf/port.json) and refuses a wrong table with the old generator's rules.
- Router.java: the old Core ModelGate. resolve(job, app, verified, probe, breaker, now) -> port, hold, why, tried;
  after() for the next server of a chain; heldPort/chatPorts for sharing Chat's servers; busy/health from llama-server's
  /health and /slots; next() for a held job.
- Choice.java: which of the running models gets a job (called by resolve): the pick, what a model can do, the measured
  record (library/mind Mind.models, handed in by core/work ModelFacts), speed when two are as good. The pages ask it with
  models.choose and tell a check's verdict with models.outcome (web/meridian-router.js). jobs.json "measure" names the kind
  of results a job is judged by when it is not the job's own name.
- Breaker.java: per-server circuit breaker (60 s cool-down, one test request).

What the servers say comes in through Router.Probe; the phone side (HTTP to 127.0.0.1) is wired at the end.
Chat's own routing in chat.js (meshRoute and the rest, listed in found/) is front-end and is redone last, on this table.

One change from the old code: it removed trailing slashes from a URL before reading its port. Java's URI reads the same
port with or without them, so that step did nothing and is gone (the golden check passes without it).

golden/run.sh records the old ModelGate's answers (with ModelRoles, WorkUrls, PortRules, Ports, all unchanged).


## Core composition and engine.* dispatcher

\`CoreApp.wire\` owns registration of the \`engine.\` prefix with \`FamilyDataProvider\` before providers are created. \`EngineApi\` is a provider-independent handler and warm-up entry point; it delegates to the owning \`Ask.answer\` result and does not duplicate speed, fit, memory, token, learning, pulse or pack logic. Keep the Core station's \`after\` list aligned with Router's declared dependencies and test every page-facing \`engine.*\` call site against the dispatcher.
