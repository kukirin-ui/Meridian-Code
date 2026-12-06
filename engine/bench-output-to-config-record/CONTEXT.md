# Bench result to configuration

A measured run to an entry in the configuration base.

- Kind: converter · state: found · after: bench-runner, verified-configuration-base

## Where it is today

- apps/chat/web/autotune.js (keepUndo, write, undo, label, rank, markBest, decide, choices, pack, use)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- use() writes the winning setup straight into the model's settings (with undo); nothing is written as a base entry yet.

## Inputs

bench results

## Outputs

a configuration entry (today: the model's settings)
