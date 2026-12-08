# MoE world 8080

The MoE port: dense part in real RAM and on the GPU, experts mapped from storage.

- Kind: endpoint · state: found · after: world-starter

## Where it is today

- apps/chat/web/moe.js (gb, st, info, kvMB, parse, probe, tier, fit, masterModel, active, route, failed)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- info() reads experts and active parameters from the GGUF; fit() decides with the part that must stay in real RAM (6 GB budget), RAM Plus never counted.
- route() makes the Master answer every turn while it runs, else line 1 answers.
- memOpts() in settings-to-flags adds --cpu-moe for a MoE on the GPU.

## Inputs

a MoE model, the phone's RAM and storage

## Outputs

a running Master, or why it is not active

Before 2026-12-08 this folder was engine/moe-world-8080: The MoE port: dense part in real RAM and on the GPU, experts mapped from storage.
