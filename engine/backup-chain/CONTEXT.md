# Backup chain

The order a job falls back in when a world is down or busy.

- Kind: rule · state: found · after: none

## Where it is today

- docs/ports.json (models.jobs)
- apps/chat/web/chat.js (SEAT1_DOWN, coreAnswerNow)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- The table's jobs: a seat (one port) or a chain (ports in order).
- Chat has its own fallback too: coreAnswerNow() sends a refused 8080 turn once to 8081. Two places decide fallback today.

## Inputs

a job

## Outputs

the ports in order

## Merged into `engine/router`

The chains are the jobs' port orders in bus/ports' ports.json; engine/router's Router walks them and its Breaker skips a failed port. Chat's own retry is gone (DUPLICATES.md C1), so one place decides fallback.
