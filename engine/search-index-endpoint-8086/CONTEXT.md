# Search endpoint 8086

The search server in front of the index: cosine first, then the reranker orders the best 30.

- Kind: endpoint · state: found · after: search-world-8085, search-index

## Where it is today

- knowledge/pack/vector-search-server.py (Handler, main)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Without 8089 it falls back to a stricter cosine cut (0.55); /health says whether the reranker is up.

## Inputs

a query

## Outputs

ordered cards
