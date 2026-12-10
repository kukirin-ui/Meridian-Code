# Port 8085, the reranker

The reranker: orders the cards the embedded model found; woken by the first search, sleeps after its idle minutes.

- Kind: endpoint · role: rerank · owner: core · keep: demand, idle 10 min · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for (role, owner, keep, idle). The router reads it from here; there is no other list.
- conf/preset.env: how it runs (build, model, context, threads, cores, GPU layers, arguments). The owner picks the model;
  any model of the port's role works.
- Until 2026-12-08 the reranker was on 8089; the owner moved it here.

## Where it is today

- apps/chat/web/port-windows.js (SEM_DEF, semCfg, semModel, semFound, semScript, semWriteSoon, semStart, rerankScript, rerankVerdict)
- knowledge/pack/vector-search-server.py (Reranker)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- 8085 is the reranker port in the current canonical table. Its preset is started through engine/start-port; it must have its own private binary at ~/.meridian/ports/8085/bin/llama-server. The vector-search service may wake it through Core's model routing; it does not borrow the embedding server's binary.

## Inputs

a query and up to 30 card texts

## Outputs

relevance scores

Before 2026-12-08 this folder was engine/reranker-8089: Reads the question and each candidate together and orders them; 8086 wakes it and lets it sleep.
