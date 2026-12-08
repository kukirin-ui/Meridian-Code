# Port 8083, the GPU build

The GPU build's port: a small model on the GPU.

- Kind: endpoint · role: chat · owner: chat · keep: demand, idle 3 min · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for (role, owner, keep, idle). The router reads it from here; there is no other list.
- conf/preset.env: how it runs (build, model, context, threads, cores, GPU layers, arguments). The owner picks the model;
  any model of the port's role works.
- Until 2026-12-08 this was NullCloud's own, normally empty seat; NullCloud now uses Chat's models through Core.

## Where it is today

- docs/ports.json (models.servers.8083)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Declared in the table (keep: manual); Core never starts it.

## Inputs

NullCloud's own model

## Outputs

a server on 8083 when NullCloud runs one

Before 2026-12-08 this folder was engine/nullcloud-endpoint-8083: NullCloud's own model server, last in NullCloud's order; normally empty.
