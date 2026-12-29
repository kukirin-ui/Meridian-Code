# Pack

The knowledge pack (data/knowledge-pack.json, 4541 cards) and the agent layer's text for each app and model size.

- Kind: store · state: built · after: kernel/json · web after: front/chat-kit, kernel/page, learn-gate

## The code

From meridian-knowledge.js (FAMILY, fill, sizeFor, agent, prefixFor (lines 295-311)), rewritten in Java. model-context's SameAsOldEngineTest holds every station of the search to the old engine's answers on the real pack: 1347 questions, the same cards, scores to 1e-9 and the same model text.

## The math

- size: mini under 2B, small under 4B, else full

## Data

- src/main/resources/knowledge-pack.json: the pack as Core serves it (version 2026-11-18, 4541 cards: 742 proven, 3263 verified, 397 inbox, 139 method)
