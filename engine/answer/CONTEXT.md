# Ask a model

- Kind: script · state: built · after: - · web after: bus/ports, cloud/complete, adapter-manager, bench-runner, fit, gguf-reader, model-catalog, port-preset, router, start-port, stop-port, front/chat-kit, front/workspace-selector, kernel/model-tools, kernel/page, kernel/text, phone/termux-jobs

A message for a model on this phone, from start to end. Chat's turn asks; it knows nothing of files, ports, adapters or sampling.

- **models.ready** picks the model and starts it. First Core weighs the message (`engine.weigh`, Rust, native/learning
  difficulty): 1 talk, 2 a quick question, 3 code and reasoning, 4 hard thinking. The smallest model that is strong enough gets it
  at once; no model judges itself or another one. Then this phone's own record: a model that gave way on two or more judged
  messages like this one, and more often than not, is passed over. Line 2 (its own server) takes hard messages when it is the
  bigger one, easy ones when it is the smaller one. A model that does not start hands over to the next.
- **models.answer** builds the request in that model's own form (fitted to its context, its adapter, its makers' sampling,
  thinking only where it helps, tools only for a model that was measured good with them) and sends it through Core. Seat 2 is
  behind it. A short side job for the helper or the judge seat never starts a model.
- **models.better** is for what still goes wrong: the same model once more when the cause can be removed (it was closed by
  Android, its template refuses the rules, its context can grow), else a stronger one. What it had to take over is kept as a
  failed answer, so the next message like it starts higher. Whether an answer is one at all is `engine.judge` (Rust,
  native/learning answer): empty, "I don't know", a loop, the question repeated. It never says that an answer is right.

The other apps get the same scale from Core: a talk or reading job (chat, aurora, read, research) without judged results goes to
the smallest running model that is strong enough for its newest message (engine/router Choice, core/work ModelFacts.need). It
starts nothing, and a model whose name does not say its size changes nothing.
The same judge stands behind them: when such an answer is none, Core lets the next bigger model that already runs answer once
instead (core/work WorkService, Router.bigger), and the job's route says who took over and why. If that one fails, the first
answer comes back. Streamed answers and first answers slower than 40 seconds stay as they are; nothing is started for it.

How good the scale is: on 30 new questions it was not set with, 26 went where a person sent them; the regular expression before
it had 19. Its own set of 53 is in native/learning/src/difficulty.rs.

A model travels between the asks as plain facts (name, size, line, why, what was tried); nothing is kept here.
