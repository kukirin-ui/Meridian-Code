# GPU world 8081

The GPU port: Vulkan build and GPU settings.

- Kind: endpoint · state: found · after: world-starter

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
