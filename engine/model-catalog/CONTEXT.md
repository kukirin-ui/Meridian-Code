# Model catalog

The model files on the phone: found, added, moved, sized; embedding and reranker files kept apart.

- Kind: store · state: proposed · after: gguf-reader

## Where it is today

- apps/chat/web/chat.js (meshPath, isEmbeddingModel, meshModels, meshName, scanModels, addModel, xferModel, autoSizeNext)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Recognized in the code but missing from the map: every world needs it to know which files exist.

## Inputs

the model folders

## Outputs

model records
