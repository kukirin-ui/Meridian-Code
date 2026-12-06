# Router

Picks the world for each job by the table, health and load; apps never pick a port.

- Kind: service · state: found · after: residency-manager, backup-chain

## Where it is today

- apps/core/android/core/src/main/java/com/meridian/core/work/ModelGate.java
- apps/chat/web/chat.js (meshNeed, meshLevel, bySize, meshUsable, meshRoute, line2For, meshNext, meshWeak)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- ModelGate.resolve() takes a seat's port, or the first chain port that is up; after() takes the next on failure; a breaker skips a failed port 60 s.
- Chat also routes inside itself: meshRoute() picks a model by how hard a message looks (levels, smallest that can), line2For() the stronger second line.

## Inputs

a job, health of the worlds

## Outputs

one port, or none and why

## Correction to the map

The map pointed at shared/web/meridian-router.js: that file routes knowledge cards (ICM policy and skills), not model requests; it belongs to core/knowledge.
