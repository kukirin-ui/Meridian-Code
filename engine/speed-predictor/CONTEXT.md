# Speed predictor

How fast a model will write on this phone before it is loaded, from speeds this phone really showed.

- Kind: converter · state: proposed · after: gguf-reader, bench-runner

## Where it is today

- apps/chat/web/speed-predict.js

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Recognized but missing from the map; method from magnitudedev/magnitude (bytes read per token over measured streaming speed).

## Inputs

metadata, past measurements

## Outputs

predicted tokens per second
