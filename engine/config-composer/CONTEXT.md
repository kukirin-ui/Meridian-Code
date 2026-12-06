# Configuration composer

Owner's basics plus a chosen configuration plus his changes: the one set of values a world starts with.

- Kind: service · state: found · after: verified-configuration-base, gguf-reader, memory-estimator

## Where it is today

- apps/chat/web/chat.js (meshTune, meshTuneFor, portTune, samplingFor)
- apps/chat/web/model-cards.js
- apps/chat/web/tweaks-pro.js (RUN_KEYS, saved, capture, apply, clean)
- apps/chat/web/autotune.js (fitCtx, layers, nglOf, coresMask)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- meshTuneFor() merges a model's own settings over Chat's defaults (and moves pre-3.0.37 settings once).
- portTune() lays a port's own pod settings over that.
- samplingFor() + model-cards.js add the model makers' sampling per request unless the owner set his own.
- Presets (capture/apply) copy a whole set onto a model; a preset is a configuration, not a separate kind of thing.

## Inputs

owner's settings, a configuration from the base, the port

## Outputs

one composed configuration, each value with where it came from

## Open question

Today values carry no source; the station's contract should keep one per value.
