# Query

A question as word groups: phrases, Croatian roots to English card words, English synonyms; a Croatian case ending on a known word is that word.

- Kind: converter · state: built · after: words, kernel/jscompat

## The code

From meridian-knowledge.js (PHRASES, HR, EN, groups (lines 65-131)), rewritten in Java. model-context's SameAsOldEngineTest holds every station of the search to the old engine's answers on the real pack: 1347 questions, the same cards, scores to 1e-9 and the same model text.

## The math

- weights: a word 1, its synonyms 0.7; a phrase or a Croatian root 0.9
