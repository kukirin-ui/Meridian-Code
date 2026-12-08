# Port presets

Every port's preset (role, build, model, flags) in one format: kept, checked and changed here, the same way for every port.

- Kind: store · state: built · built the new way (RULES.md at the top of the repo)

What is here:
- conf/presets/: one per port. 8080, 8081, 8082: chat (MiniCPM5-15B-A2.5B, Qwen3.5-4B, Qwen3.5-0.8B, the models on the
  phone on 2026-12-08). 8085: embedding, Qwen3-Embedding-0.6B, Core's search by meaning (Core's knowledge, the Fixer's
  retrieval, Android Lab's cases). 8089: rerank, Qwen3-Reranker-0.6B. Their numbers are starting values until a port's
  start (READY) and a speed test on the phone prove them.
- script/check.sh: is a preset right? OK port role, or BADPRESET key. script/set.sh: changes one key of any port's preset,
  checked on a copy first.
- src/: Preset.java, the same checks for Core; PresetTest runs the script and the Java on the same 1,000 presets.

What each role needs (llama.cpp and the models' own cards):
- embedding: --embedding and a --pooling (Qwen3-Embedding: last). The batch holds the longest text sent (-b, -ub = CTX).
- rerank: --reranking --pooling rank. Many GGUFs of Qwen3-Reranker lack the rank head and give near-zero scores without
  an error; start-port proves a rerank port with a test pair before it says READY.
- chat: neither flag.
