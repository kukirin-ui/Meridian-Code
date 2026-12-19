# Aurora

Aurora, Meridian Intelligent Assistant: the intelligent system for voice, ears, wake word, and shared assistance across all five Meridian apps. Her voice and settings live in Core and stay on the phone.

- Kind: service · state: built · after: bus/ports, core/settings, care/survival, voice/wake, third/sherpa-onnx, kernel/rust

## The front door (meridian-door.js)

Whatever the owner asks Aurora to make, change, test, draw or read goes to the engine that does it (Code on request,
Forge, Coder, Fixer, Android Lab, Media, NullCloud), and a question stays hers (Chat). Cheapest first: a verb chip
(Make, Fix, Test, Draw, Read, Compare, Ask), then rules that leave no doubt (a project path, a traceback, a link, an
APK), then meaning on Core's embedding model (job "embed"; the examples' vectors made once and kept as int8), then
the model only when meaning is unsure (one word, held to the route names by a grammar). Without Core: the examples'
shared words, said to be a guess. A plain question never wakes the embedding model. She says where a request goes
and why, and sends it only on the owner's yes; "Somewhere else" teaches the door (learn). The request arrives on
the engine's page filled in (Parallel's routeTask, MeridianCoder.prefill); the owner starts it there. The thresholds
are set from held-out sentences (tools/bench/router, CLAUDE2-TASKS-2), not guessed (tune). Not engine/router (which
picks a model server for a job) and not meridian-router.js (which picks knowledge cards).
