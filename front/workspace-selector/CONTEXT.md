# Workspace selector

The world the owner is working in; it changes what he edits, never where requests go.

- Kind: ui · state: found · after: none

## Where it is today

- apps/chat/web/chat.js (workPort)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- workPort() reads X.workPort (the corner marker); only the owner changes it.

## Inputs

the owner's choice

## Outputs

the world in focus

## Files

The port the owner works in (workPort): the marker in Chat's corner. Moved from engine/build-manager's page file unchanged.

- `web/chat-workspace-selector.js`
