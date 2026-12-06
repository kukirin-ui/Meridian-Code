# GGUF reader

Reads a model file's header: architecture, layers, experts, context length, vocabulary, size.

- Kind: converter · state: found · after: none

## Where it is today

- apps/chat/web/chat.js (ggufMeta, bpwOf, paramsFromMeta, fitReadMeta)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- ggufMeta() parses the GGUF key/value header in the page (JavaScript, from bytes Termux reads with head -c), not with a llama.cpp tool.
- fitReadMeta() runs the Termux read and stores the result on the model record (m.meta).
- paramsFromMeta() turns tensor counts into a parameter count; bpwOf() guesses bits per weight from the quant name.
- Its output is used by the memory estimator, the MoE world, the draft-model picker and the speed predictor: one reader, several readers of its result.

## Inputs

a model file path

## Outputs

metadata record: arch, layers, experts, experts used, context, vocab, bytes, parameters
