# Port 8081, main

Main model, seat 2: the Fixer's first line and its adapters; with 8080 it carries Android Lab and research, and answers Chat when 8080 is down or busy.

- Kind: endpoint · role: chat · owner: chat · keep: demand, idle 10 min · after: engine/port-preset, engine/start-port
- conf/port.json: what the port is for (role, owner, keep, idle). The router reads it from here; there is no other list.
- conf/preset.env: how it runs (build, model, context, threads, cores, GPU layers, arguments). The owner picks the model;
  any model of the port's role works.

## Where it is today

- apps/chat/web/ports-page.js (role, label)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Today 8081 is 'Seat 2 · Worker and backup' and its default preset is gpu (ports-page.js PORTS/DEF); there is no GPU-only logic of its own.
- Its job routes: fix (first), helper, classify; it is Seat 1's backup in the chat chain.

## Inputs

a model, the gpu preset

## Outputs

a running server on 8081

## Correction to the map

The map pointed at shared/web/port.js: that file is the one-time export/import from the merged app, not a port world.

Before 2026-12-08 this folder was engine/gpu-world-8081: The GPU port: Vulkan build and GPU settings.
