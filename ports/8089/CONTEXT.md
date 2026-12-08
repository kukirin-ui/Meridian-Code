# Reranker 8089

Reads the question and each candidate together and orders them; 8086 wakes it and lets it sleep.

- Kind: endpoint · state: found · after: world-starter

## Where it is today

- apps/chat/web/port-windows.js (SEM_DEF, semCfg, semModel, semFound, semScript, semWriteSoon, semStart, rerankScript, rerankVerdict)
- knowledge/pack/vector-search-server.py (Reranker)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Chat writes ~/.meridian/ports/8089/start.sh and idle; 8086 runs start.sh on the first search and kills the port after its idle minutes.

## Inputs

a query and up to 30 card texts

## Outputs

relevance scores

Before 2026-12-08 this folder was engine/reranker-8089: Reads the question and each candidate together and orders them; 8086 wakes it and lets it sleep.
