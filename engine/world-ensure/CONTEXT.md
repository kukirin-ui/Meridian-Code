# World ensure

Makes a world's build match its preset: copy an existing build, or build once in the background.

- Kind: script · state: found · after: build-manager

## Where it is today

- apps/chat/web/ports-page.js (dir, env, profile, setProfile, buildCfg, key, ensure, writeEnsure, statusScript, parse)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- writeEnsure() writes ~/.meridian/ports/<port>/ensure.sh; it prints one line: OK (own build or Termux package) or BUILDING.
- The start of a closed port (search-up.sh, the reranker) reads that line and refuses to start without its own build (NOBUILD).
- Presets per port: gpu, cpu, mine, package.

## Inputs

a port, its preset

## Outputs

the port's bin/ ready, or a build started
