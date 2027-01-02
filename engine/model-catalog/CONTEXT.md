# Model catalog

The model files on the phone: found, added, moved, sized; embedding and reranker files kept apart.

- Kind: store · state: built · after: gguf-reader · web after: bus/ports, bench-runner, fit, model-store, port-preset, router, start-port, front/chat-kit, kernel/page, kernel/text, phone/files

## Where it is today

- apps/chat/web/chat.js (meshPath, isEmbeddingModel, meshModels, meshName, scanModels, addModel, xferModel, autoSizeNext)


## What the code really does

- Recognized in the code but missing from the map: every world needs it to know which files exist.

## Inputs

the model folders

## Outputs

model records

## On the phone (script/models.sh) and the catalog (conf/catalog.json)

- script/models.sh lists ~/models for Core › Models: each .gguf and .litertlm with its size and the ports whose preset
  names it, stopped downloads (*.part), the trash, and each port's own preset (model, context, undo steps). Remove moves
  a file to ~/models/.trash (refused while a port uses it), restore brings it back, only empty deletes.
- conf/catalog.json: the models Boot offers, each pinned by size and SHA-256 (Hugging Face's Git LFS ids), with its kind
  (gguf for llama.cpp ports, litertlm for LiteRT-LM ports), role (chat, embedding, rerank), licence and why it is there.
  Read 2026-12-12: Gemma 4 E2B and E4B and Qwen3 0.6B for LiteRT-LM; Qwen3.5 0.8B, 4B and 9B and Gemma 4 E4B as GGUF;
  Qwen3 Embedding 0.6B and EmbeddingGemma 300M; Qwen3 Reranker 0.6B. tools/build/topology_assets.py puts it in Core's APK.
  The same day a HEAD of each file was read again: X-Linked-ETag still matches every pin. The short id in the CDN
  redirect path is not the checksum. On 2027-01-02 Gemma 4 E2B (`gemma-4-E2B-it.litertlm`) was pinned again from a HEAD:
  2481831936 bytes, SHA-256 3bbd6af6e175fec302cf1a0ebbbf13a0dd15a446215e20abec980042d9f27415. Qwen3 0.6B is unchanged.
- Any other model is a file the owner puts in ~/models. Boot opens Hugging Face for that port's kind (core-models.js);
  it does not ask for a pasted link. HfLink still pins a link if one is given to ports.get. Gated repositories (a sign-in)
  are not reached.
