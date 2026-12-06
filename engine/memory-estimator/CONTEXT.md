# Memory estimator

Model metadata plus settings to the RAM a run needs: weights, chat memory (KV), compute buffers, prompt cache.

- Kind: converter · state: found · after: gguf-reader

## Where it is today

- apps/chat/web/chat.js (KVB, kvLayers, recurrentBytes, fitEstimate, fitBackendName, realCtx, estTok, fitToContext)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- fitEstimate() is the Fit check's maths: weights + KV for the context and KV type + compute buffer, per backend.
- kvLayers()/recurrentBytes() handle hybrid models (Qwen3.5: KV only on the full-attention layers, plus a recurrent state).
- fitToContext()/estTok() trim a chat to the real context the server reported (a second, request-side use of the same numbers).
- The MoE world has its own fit maths (moe.js fit(): the part that must stay in real RAM); two estimators exist today.

## Inputs

metadata (gguf-reader), context, KV type, backend

## Outputs

bytes needed, fits or not, largest context that fits

## Open question

Merge moe.js fit() into this station so there is one estimator?
