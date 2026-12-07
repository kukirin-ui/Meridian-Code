# Vectors

The vector store of the fix cards (int8 with a scale per card) and the cards closest to a question's vector.

- Kind: store · state: built · after: kernel/json

## The code

From meridian-knowledge.js (decodeVectors, vectorSearch (lines 357-375, 393-411)), rewritten in Java. model-context's SameAsOldEngineTest holds every station of the search to the old engine's answers on the real pack: 1347 questions, the same cards, scores to 1e-9 and the same model text.

## The math

- cosine = sum(q * v * scale) / |q|; kept at 0.55 or more, best first, 10 at most
