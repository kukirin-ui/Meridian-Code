# World registry

The list of worlds: the declared ones and those the owner added, with role, preset and state.

- Kind: store · state: proposed · after: none

## Where it is today

- apps/chat/web/ports-page.js (PORTS, DEF, syncExtra, addPort, removePort, nextFree, known)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Recognized but missing from the map: Ports, the Framework page and the starters all read it.

## Inputs

docs/ports.json and the owner's added ports

## Outputs

worlds with role and preset
