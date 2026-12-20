# Adapter manager

LoRA adapters per base model: which files belong to a model, which adapter a request uses, their ids on the server.

- Kind: service · state: built · after: gguf-reader · web after: bus/ports, port-preset, start-port, front/chat-kit, kernel/page, kernel/text, phone/termux-jobs

## Where it is today

- apps/chat/web/chat.js (adapterBaseKey, adapterOwner, meshAdapters, adapterRecency, meshAdapterSet, adapterSwapLater, loraFor, turnRole)
- shared/web/meridian-adapters.js


## What the code really does

- Chat loads a base with every adapter of that base (<base>.<slot>.lora.gguf) at scale 0 (--lora-init-without-apply); a request names its adapter.
- meridian-adapters.js is the same idea for the other apps: it reads GET /lora-adapters through Core once a minute and maps a slot to an id.
- Training outcome code (trainAll, trainLog, trainOutcome…) lives next to it in chat.js but is learning, not running: left for core/.

## Inputs

base model, the adapter files on the phone, a request's job

## Outputs

the --lora flags at start; {id, scale} per request
