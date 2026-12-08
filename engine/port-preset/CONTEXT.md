# Port presets

Every port's preset (role, build, model, flags) in one format: kept, checked and changed here, the same way for every port.

- Kind: store · state: built · built the new way (RULES.md at the top of the repo)

What is here:
- The presets themselves live with their ports: ports/PORT/conf/preset.env (everything for a port in its folder).
  conf/model-cards.json: the sampling each model family's makers recommend, per request.
- The ports today: 8080, 8081, 8082: chat (MiniCPM5-15B-A2.5B, Qwen3.5-4B, Qwen3.5-0.8B, the models on the
  phone on 2026-12-08). 8085: embedding, Qwen3-Embedding-0.6B, Core's search by meaning (Core's knowledge, the Fixer's
  retrieval, Android Lab's cases). 8089: rerank, Qwen3-Reranker-0.6B. Their numbers are starting values until a port's
  start (READY) and a speed test on the phone prove them.
- script/check.sh: is a preset right? OK port role, or BADPRESET key. script/set.sh: changes one key of any port's preset,
  checked on a copy first.
- src/: Preset.java, the same checks for Core; PresetTest runs the script and the Java on the same 1,000 presets.

Any model in any role: MODEL is the owner's choice. The role decides its own flag (the start adds --embedding or
--reranking), llama.cpp takes the pooling the model's own file names, and a MoE is seen in the file itself. ARGS holds
only the owner's tuning. READY (start-port) proves the model does the role's job, whatever model it is.

## Taken in (2026-12-08, with the owner's yes)

- config-composer (built): Owner's basics plus a chosen configuration plus his changes: the one set of values a world starts with. Its code composed settings the old way; a port preset is the one set of values now.
- world-registry (proposed): The list of worlds: the declared ones and those the owner added, with role, preset and state. The list of ports is the ports/ folder, one folder per port.
