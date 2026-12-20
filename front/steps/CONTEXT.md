# Work steps

- Kind: ui · state: built · after: - · web after: kernel/clock, kernel/page, media/diagram

One sheet for the whole family that shows what an engine is doing, step by step, while it does it.

- **Who says steps:** the Fixer (each fix and each candidate), the Lab (loading the model, each test), Code on request (each stage, write and sandbox run), the Coder (every line of its log) and Media (every line of its work). Each engine calls `MeridianSteps.begin(engine, title)` once and then says its steps.
- **Model and Core calls:** every call through MeridianJobs while exactly one run works on the page is a step of that run by itself. It names Core's job, the port Core chose (and the ports it tried, and why) and the time. If it fails, it gives Core's reason. Jobs does this in one place, so no engine repeats it.
- **What you see:** a pill at the bottom while a run works and for 30 s after it ends. The pill shows the engine and its current step. A tap opens the sheet: one row per step with its kind, its time and whether it failed. Tap a row for its words. With more than one run, chips at the top switch between them.
- **Not this station:** the phone's numbers during a benchmark (clocks, heat, memory, speeds). That is Chat's live window (`front/chat/web/live-gadget.js`), and the Lab keeps using it.
- **Diagram:** the same sheet has a Diagram button. It draws the run already listed, through `MeridianDiagram.fromRun`. A step that has not ended is not given an end. The Fixer and the Lab do not get a second window; this is the one they already write.
- Nothing is kept on the phone and nothing is sent anywhere. The steps live in the page while it is open (the last 12 runs, 400 steps each).

## In a notification

When you leave the app while an engine works, the run shows as a progress notification (front/shell `RunNotice`):
the step now, a bar when the engine said how many steps there are (`run.total(n)`), and Stop when the engine handed in
its own stop (`run.onStop(fn)`; the Coder and Model Lab do). Back in the app it goes away. Android 16 gets its
progress-centric style; older Android a normal progress notification. The first run asks once whether Meridian may show
notifications. While the app is in the background Android may pause its page, so the notification moves on only while
the page can still run (Core's lease keeps Parallel's Auto feed running).
