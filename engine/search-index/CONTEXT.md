# Search index

The vectors of every card, and the cosine search over them.

- Kind: store · state: found · after: none

## Where it is today

- knowledge/pack/vector-search-server.py (Index)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Index loads the card vectors, embeds a query through the embedding server and ranks by cosine.

## Inputs

cards and their vectors

## Outputs

top cards for a query

## Taken in (2026-12-08, with the owner's yes)

- search-index-endpoint (found): The search server in front of the index: cosine first, then the reranker orders the best 30. The function; the port itself is the search station under ports/.

## A changed embedding model (Core › Boot)

vector-search-server.py reads which model the embedding port runs (/v1/models, every 10 s) and compares it with the
index's header. Another model: /search answers 503 {"rebuilding": true, "index_model", "embedding_model"}, /health says
rebuilding and not ready, and build_vectors.py runs in the background for the new model (log: ~/.meridian/index-build.log;
a lock file lets only one build run, so Core's own rebuild after a change and this one never collide). The builder writes
to .building and replaces the index in one step; the server sees the new time stamp and loads it. Until then the apps
use the keyword search (meridian-knowledge falls back when the remote search fails). build_vectors.prompts holds each
model's prefixes: EmbeddingGemma "task: search result | query: " and "title: none | text: "; Qwen3 Embedding an
instruction on the question and nothing on the cards (so existing Qwen3 indexes stay valid).
