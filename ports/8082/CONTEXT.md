# Port 8082, the CPU build

The CPU build's port: a small model on the CPU (format, judge).

- Kind: endpoint · role: chat · owner: chat · keep: demand, idle 3 min · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for (role, owner, keep, idle). The router reads it from here; there is no other list.
- conf/preset.env: how it runs (build, model, context, threads, cores, GPU layers, arguments). The owner picks the model;
  any model of the port's role works.

## Where it is today

- nowhere


## What the code really does

- Today 8082 is 'Seat 3' (judge, format) with the cpu preset by default; CPU behavior is selected by the preset's `-ngl 0`, not by a separately compiled CPU-only binary.
- `conf/build.env` uses `package`: setup copies the Termux package binary into this port's private `~/.meridian/ports/8082/bin/llama-server`. It does not claim that CMake CPU-only flags were compiled into the package.

## Inputs

a model, the cpu preset

## Outputs

a running server on 8082

## Correction to the map

Same as 8081: shared/web/port.js is not a port world.

Before 2026-12-08 this folder was engine/cpu-world-8082: The CPU port: the owner's CPU build and CPU settings.
