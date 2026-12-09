# Port 8084, the embedded model

The embedded model (text to vectors) that works in Core: search by meaning for Core's knowledge, the Fixer and Android Lab.

- Kind: endpoint · role: embedding · owner: core · keep: always, idle 0 min · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for (role, owner, keep, idle). The router reads it from here; there is no other list.
- conf/preset.env: how it runs (build, model, context, threads, cores, GPU layers, arguments). The owner picks the model;
  any model of the port's role works.
- Until 2026-12-08 the embedding model was on 8085 and 8084 was a spare endpoint; the owner made them one port.

## Where it is today

- knowledge/pack/scripts/search-up.sh
- apps/chat/web/search-model.js
- apps/chat/web/port-windows.js (embedScript, embedVerdict)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- search-up.sh starts 8085 (--embedding --pooling last) and 8086, closed: its own build only, NOBUILD otherwise; settings in ~/.meridian/search.conf.
- search-model.js is Chat's card for it. It fetches search-up.sh from the app (the file in care/maintenance); it does not keep a copy.

## Inputs

the embedding model file, search.conf

## Outputs

vectors on 8085

Before 2026-12-08 this folder was engine/search-world-8085: The embedding model: text to vectors for search by meaning; Core starts it with the search.

## Taken in (2026-12-08, with the owner's yes)

- embedding-service-8090 (merged): Merged into search-world-8085 in 3.0.37: it duplicated 8085. The old code itself merged it into 8085 in 3.0.37: it duplicated 8085.
