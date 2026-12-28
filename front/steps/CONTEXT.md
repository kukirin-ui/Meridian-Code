# Work steps

- Kind: ui · state: built · after: - · web after: bus/ports, kernel/clock, kernel/page, media/diagram

One sheet for the whole family that shows what an engine is doing, step by step, while it does it.

- **Who says steps:** the Fixer (each fix and each candidate), the Lab (loading the model, each test), Code on request (each stage, write and sandbox run), the Coder (every line of its log) and Media (every line of its work). Each engine calls `MeridianSteps.begin(engine, title)` once and then says its steps.
- **Model and Core calls:** every call through MeridianJobs while exactly one run works on the page is a step of that run by itself. It names Core's job, the port Core chose (and the ports it tried, and why) and the time. If it fails, it gives Core's reason. Jobs does this in one place, so no engine repeats it.
- **What you see:** a pill at the bottom while a run works and for 30 s after it ends. The pill shows the engine and its current step. A tap opens the sheet: one row per step with its kind, its time and whether it failed. Tap a row for its words. With more than one run, chips at the top switch between them.
- **Not this station:** the phone's numbers during a benchmark (clocks, heat, memory, speeds). That is Chat's live window (`front/chat/web/live-gadget.js`), and the Lab keeps using it.
- **More about a step:** `step`, `done` and `note` take a last argument: `{ lane, engine, judged, undone, by, diff, out, cards }`. The diagram shows it; nothing is guessed when it is missing.
- **A run in a run:** `begin(engine, title, { parent: id })`, or `run.holds("Fixer")` before the inner run begins. Its steps are drawn inside the outer run, and while it works it is the run that calls to Core and other engines land in.
- **Quiet runs:** `begin(engine, title, { quiet: true })` for work its own page shows already (an answer in Chat, a command in the Console): on the sheet, but no pill, no notification, no line in the log.
- **Other engines:** an ask that starts while one run works (`MeridianEngines.listen`) is a step of that run with the engine's name; what was asked and answered is not heard.
- **Every app writes here:** Chat (a message and its answer), Parallel (console commands, your code in the Sandbox), Gaming (tuning, Isolate, benchmarks, the speed test), NullCloud (reading, Studio, starting and getting a model), Core (setup, Self-Test, repairs, the ports).
- **Diagram:** the same sheet has a Diagram button. It draws the run already listed, live: Steps (its branches, `MeridianDiagram.fromLadder`) and Times (`MeridianDiagram.fromRun`). A step that has not ended is not given an end. The Fixer and the Lab do not get a second window; this is the one they already write.
- Nothing is kept on the phone and nothing is sent anywhere. The steps live in the page while it is open (the last 12 runs, 400 steps each).

## In a notification

When you leave the app while an engine works, the run shows as a progress notification (front/shell `RunNotice`):
the step now, a bar when the engine said how many steps there are (`run.total(n)`), and Stop when the engine handed in
its own stop (`run.onStop(fn)`; the Coder and Model Lab do). Back in the app it goes away. Android 16 gets its
progress-centric style; older Android a normal progress notification. The first run asks once whether Meridian may show
notifications. While the app is in the background Android may pause its page, so the notification moves on only while
the page can still run (Core's lease keeps Parallel's Auto feed running).
