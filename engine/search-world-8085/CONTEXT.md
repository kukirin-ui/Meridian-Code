# Search world 8085

The embedding model: text to vectors for search by meaning; Core starts it with the search.

- Kind: endpoint · state: found · after: world-starter

## Where it is today

- knowledge/pack/scripts/search-up.sh
- apps/chat/web/search-model.js
- apps/chat/web/port-windows.js (embedScript, embedVerdict)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- search-up.sh starts 8085 (--embedding --pooling last) and 8086, closed: its own build only, NOBUILD otherwise; settings in ~/.meridian/search.conf.
- search-model.js is Chat's card for it (a copy of search-up.sh is embedded as STARTER; a test keeps them equal).

## Inputs

the embedding model file, search.conf

## Outputs

vectors on 8085
