# ADR-0020: Work moves by model, not by place

- Status: DRAFT (Claude, 2026-12-07, at the owner's invitation: "if you know a better one, write it")
- Would replace: ADR-0018 (circles of three workers and a closer) and ADR-0019 (the city), both PROPOSED on 2026-12-05
  and never built

## Context

ADR-0018 and ADR-0019 place the work in a city: Core in the middle, an inner ring of four towers (fix, debug, lab,
verify), an outer ring of one tower per app, rails both ways, four gates, and a controller that moves work from A to D by
the shortest way. Neither was built; both say to revisit "when the first towers run".

What in them is right, and stays:

- A tower or a sandbox is a folder, a queue and a limit, not a running process. Android kills background child
  processes beyond 32, counted for all apps together.
- The controller keeps no state of its own; the state lives in Core's records, so a restart continues where it stopped.
- Workers that use the same model share one llama-server with several slots (`--parallel`) instead of loading it again.
- One table says which cores and how much RAM each worker may use.
- The 1-2-3 > 4 shape: several attempts, then one that judges and closes. The fixer already works this way
  (fixer, helper, judge).

What does not hold:

- Distance. In software every queue is one step from every other. Rings, rails, gates and a shortest path solve a
  problem the phone does not have: a hop costs nothing.
- What does cost on the phone is not where the work is but what it needs: loading a model (seconds, and gigabytes of
  RAM), RAM itself, the 32 processes, and heat. The city does not route by any of them.
- Fixed numbers (eight towers, about twenty sandboxes, eight cores for towers and two for Core) were set before
  anything was measured.

## Decision (proposed)

1. A piece of work is a job record in Core: its kind, its input, the model seat it needs (from the job table, as today:
   fix asks for 8081 then 8080), its RAM and time budget, its deadline. Apps send jobs, never ports.
2. One queue per job kind (fix, debug, lab, verify, chat, write, read and so on). A queue is records in Core, not a
   process.
3. One dispatcher, with no state of its own. It picks the next job in this order:
   - a model that is already loaded and can do the job (warm before cold);
   - only if the RAM and process budget (`os/`) has room;
   - only if the heat allows it (`phone/thermal-policy`);
   - then by priority, and by age, so that no job waits forever.
4. A loaded model serves several jobs at once through its server's slots, instead of a second process.
5. A job runs in a sandbox: a folder with limits. The 1-2-3 > 4 shape becomes a job shape: a job may fan out into N
   attempts and one judging job closes it.
6. Every worker has a restart rule and a limit; past the limit it is stopped and the stop is recorded.
7. How many queues, slots and sandboxes there are comes from measurements on the phone, not from this record.
8. The live view (later, front-end) reads the job records; it needs nothing of its own.

## Consequences

- Easier: fewer model loads, which is where the phone loses most time and RAM; nothing starts that the budget cannot
  hold; counts follow measurements; a new kind of work is one new queue, not a new tower.
- Harder: the dispatcher needs each model's RAM and load time. engine/memory-estimator and engine/speed-predictor
  exist as stations for this; the load times must be measured on the phone first.
- Lost from the city: the picture of the city itself. If the owner wants it, the live view can still draw the work as
  a city; the drawing is front-end, not the way work moves.

## Revisit when

The first two job kinds (fix and chat) run through the dispatcher on the phone, with their load times measured.
