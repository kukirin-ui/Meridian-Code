# Search index

The vectors of every card, and the cosine search over them.

- Kind: store · state: found · after: none

## Where it is today

- knowledge/pack/vector-search-server.py (Index)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Index loads the card vectors, embeds a query through 8085 and ranks by cosine.

## Inputs

cards and their vectors

## Outputs

top cards for a query
