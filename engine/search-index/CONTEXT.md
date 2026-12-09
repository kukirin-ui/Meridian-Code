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
