# Library

<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->
23 stations: 22 built, 1 merged. Built with no test yet: card-search. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

The knowledge: the pack of 3559 cards and its search, what a model gets with a question, the vector store, and the fix
library's own cards (what a card is, which cards are the same, how they merge, how they rank, what they become in the
Knowledge Tree).

## Held to the old engine

model-context's SameAsOldEngineTest: the old meridian-knowledge.js answered 1347 questions over the real pack (titles,
problems, verified questions, symptoms, Croatian, multi-part questions, card ids, greetings, edge cases). words, query,
index, search, pack and model-context give the same cards in the same order, scores to 1e-9, the same helper, the same task
decision and the same model text for five model sizes. tools/golden-knowledge.js makes the golden file again.
The Java search is about 4 times faster than the old one on the same questions.

## Found in the old code

- The knowledge engine existed twice, identical: shared/web/meridian-knowledge.js and knowledge/pack/knowledge-engine.js.
- Two searches over two stores: the pack (BM25 with synonyms) and the fix library (card-search, prefix words). Both are
  kept as they are until a measurement on the same questions shows one serves both.
- keepTrust had its own copy of the trust order; it uses kernel/trust now.
