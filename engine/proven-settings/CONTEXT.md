# Proven settings

Auto-tweak for one port, the simple way: recognize the model, start from what is known, measure a small ring around it,
keep the results in Core's Mind, show the best three, apply one only when the owner says so.

- Kind: service · state: built · after: bench-runner, port-preset, library/mind, kernel/trust, gguf-reader, kernel/json, bus/ports
- Tune.java: recognize(file, header, bytes) -> family-size-quant(-moe); start(mind, port preset, model, device, table):
  Mind's best card for this model on this phone, else conf/baselines.json's first matching row, else the port's preset;
  ring(start, cores): the start plus at most 6 small changes (threads -1/+1, GPU layers -8/+8 or none, KV q4_0, half
  the context).
- Proven.java: best(mind, port, n): the cards that ran here, fastest writing first; apply(port preset, card): the
  KEY=value changes for port-preset's set.sh on that port.
- conf/baselines.json: the known starting points, one table (the owner's Simple Auto-Tweak rows and the S26 measurement).

The flow for "tune PORT": recognize -> start -> for each of the ring, one at a time: the Fit (a guard: only FIT runs) ->
bench-runner -> library/mind's BuildCard -> best three -> the owner applies one. The Fit does not choose the start.
Each port tunes and keeps its own: its preset, its cards and its applied changes never touch another port's.

Not taken from the owner's example: its "safe default" (threads half the big cores, 16 GPU layers): the port's own preset
is the owner's default already. Its MoE row (8 GPU layers, 2048 context, q4_0): start-port puts a MoE's experts on the
CPU, so all layers on the GPU holds only the shared weights; the ring still tries KV q4_0 and half the context.
