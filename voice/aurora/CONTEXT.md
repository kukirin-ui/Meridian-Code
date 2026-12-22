# Aurora

Aurora, Meridian Intelligent Assistant: the intelligent system for voice, ears, wake word, and shared assistance across all five Meridian apps. Her voice and settings live in Core and stay on the phone.

- Kind: service · state: built · after: bus/ports, core/settings, care/survival, voice/wake, third/sherpa-onnx, kernel/rust, care/pulse, fetch/download, hardware/memory-guard · web after: kernel/clock, kernel/page, media/diagram, speak

## The front door (meridian-door.js)

Whatever the owner asks Aurora to make, change, test, draw or read goes to the engine that does it (Code on request,
Forge, Coder, Fixer, Android Lab, Media, NullCloud), and a question stays hers (Chat). Cheapest first: a verb chip
(Make, Fix, Test, Draw, Read, Compare, Ask); small talk by rule; then rules that leave no doubt (a folder of the
owner's, a pasted error on one line or many, a link that is to be read, an APK to make or test); a plain question
stays Chat's without waking a model; everything else is weighed by meaning on Core's embedding model (job "embed",
the request with Qwen3-Embedding's instruction, the examples without; the built-in examples' vectors made once and
kept as int8, a learned example embedded once when it is learned), then the model only when meaning is unsure (one
word, held to the route names by a grammar). A verb list is a hint, never a gate: people name the thing as often as
they use a verb. A link given as a reference goes along with the request. Without Core: the examples' shared words,
said to be a guess. She says where a request goes and why, and sends it only on the owner's yes; "Somewhere else"
teaches the door (learn), and a request she kept for Chat by a guess gets one "That was for…" chip under her answer.
The request arrives filled in on Parallel's Coder, Code on request, Fixer (pmDiagPrefill) and Media (prefill), and on
NullCloud (route-task in its inbox); Android Lab has no box for a typed request yet, so it is only opened, and she
says so. The owner starts it there. The thresholds are set from held-out sentences (tools/bench/router), not guessed (tune). Not engine/router (which
picks a model server for a job) and not meridian-router.js (which picks knowledge cards).

## The plan across the engines (meridian-plan.js)

A request becomes a short list of asks (MeridianEngines, at most six), each with what it needs from an earlier step. The
phone, Health and the model ports are planned from their own words, one engine's work from the front door's route, and a
request joined with "and then" is cut at its joints. Only a joined request the rules do not cover goes to the model on
Core's job "agent", held by a grammar that has nothing but the asks of this build, their inputs, links to earlier steps and
the addresses, folders and ports that stand in the request. Every plan is checked before it runs; one that does not pass is
refused whole. Work that changes the phone or files, or takes long, and every guessed route, is shown first and waits for
the owner's yes ("Start it", or a spoken yes; "no" drops it); native confirmations stay where they are. The steps run under
one run id on the shared work-steps sheet, Stop reaches the engine that works, a failed step stops the rest or takes its
declared other way, and she says what was done, what was checked and what nothing checked. An engine that cannot be reached
is named, with the way to its page. An ask whose input names this build does not declare is not planned: the request goes to
the engine's page as before.

## Aurora-orchestrated Self-Test and live Board probe

- `meridian-aurora.js` recognizes self-test / self-check requests (whole-family or scoped by part, Quick or Full), presents an explicit confirmation chip, then asks `assurance.selftest` (update/setup), in every app: Core asks the owner in its own dialog before anything starts. She follows nothing herself: the event `meridian-selftest-done` brings Core's own words at the end, and a FAIL stays a FAIL. "Is everything okay" asks `assurance.health`.
- `Auralis.java` calls `CoreBoard.poke(c, "voice/aurora")` on Aurora state transitions (`power`, `start`, `stop`, `resume`, `download`, `unmodel`) so `AuroraProbe` refreshes live.
- Regression coverage: `voice/aurora/test/selftest_orchestration_test.js` and runtime receiver tests in `voice/aurora/test/doorsecuritytest.js`.
