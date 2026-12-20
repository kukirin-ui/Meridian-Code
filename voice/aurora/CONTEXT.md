# Aurora

Aurora, Meridian Intelligent Assistant: the intelligent system for voice, ears, wake word, and shared assistance across all five Meridian apps. Her voice and settings live in Core and stay on the phone.

- Kind: service · state: built · after: bus/ports, core/settings, care/survival, voice/wake, third/sherpa-onnx, kernel/rust, care/pulse, fetch/download · web after: kernel/clock, kernel/page, library/learn-gate, library/pack, media/diagram, phone/termux-jobs, speak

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
