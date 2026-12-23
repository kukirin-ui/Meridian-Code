# Proven settings

What measured best on this phone, from the build cards in Core's Mind. What to measure is not decided here: that is the
optimizer's (native/tune, run by engine/bench-runner).

- Kind: service · state: built · after: bench-runner, port-preset, library/mind, kernel/trust, gguf-reader, kernel/json, bus/ports
- Proven.java: best(mind, port, n): the cards that ran here, fastest writing first; apply(port preset, card): the
  KEY=value changes for port-preset's set.sh on that port.
  fastest(mind, model, device): a model's fastest card with its layers on this phone's GPU, for Turbo's cores.
- conf/baselines.json: the owner's Simple Auto-Tweak table. The optimizer reads it (native/tune, phone.rs table_layers): how
  many layers a model puts on the GPU when the split between CPU and GPU is tried.

Each port keeps its own: its preset, its cards and its applied changes never touch another port's.
