# Port 8084, the embedded model

The embedded model (text to vectors) that works in Core: search by meaning for Core's knowledge, the Fixer and Android Lab.

- Kind: endpoint · state: built · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for (role, owner, keep, idle). The router reads it from here; there is no other list.
- conf/preset.env: how it runs (build, model, context, threads, cores, GPU layers, arguments). The owner picks the model;
  any model of the port's role works.
- Until 2026-12-08 the embedding model was on 8085 and 8084 was a spare endpoint; the owner moved the embedding role to 8084.

## Where it is today

- knowledge/pack/scripts/search-up.sh
- apps/chat/web/search-model.js
- apps/chat/web/port-windows.js (embedScript, embedVerdict)


## What the code really does

- One way to start it: engine/start-port's start.sh with this port's preset, as every port. search-up.sh (care/maintenance)
  asks it for the model and starts the search index on 8086 beside it; Core, Chat and Setup all run search-up.sh. The owner's
  settings from Tweaks › Search model go through ~/.meridian/search.conf into the preset; `off` stays in that file.
  It requires the private binary at ~/.meridian/ports/8084/bin/llama-server and never falls back to Termux PATH.
  Test: care/maintenance/test/searchuptest.js.
- search-model.js is Chat's card for it. It fetches search-up.sh from the app (the file in care/maintenance); it does not keep a copy.

## Inputs

the embedding model file, search.conf

## Outputs

vectors on 8084

Before 2026-12-08 this folder was engine/search-world-8085: The embedding model: text to vectors for search by meaning; Core starts it with the search.

## Taken in (2026-12-08, with the owner's yes)

- embedding-service-8090 (merged): Merged into search-world-8085 in 3.0.37: it duplicated 8085. The old code itself merged it into 8085 in 3.0.37: it duplicated 8085.
