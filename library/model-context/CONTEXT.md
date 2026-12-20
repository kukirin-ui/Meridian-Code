# Model context

What a model gets with a question: the agent layer and 1 to 3 whole cards sized to the model, or NO CARD; multi-part questions; keyword and vector hits fused by reciprocal rank; whether a message is a task.

- Kind: service · state: built · after: search, pack, kernel/jscompat

## The code

From meridian-knowledge.js (compact, qaFor, icmText, label, splitQuery, forModel, forModelAsync fusion, isTask (lines 253-288, 329-340, 412-490)), rewritten in Java. model-context's SameAsOldEngineTest holds every station of the search to the old engine's answers on the real pack: 1347 questions, the same cards, scores to 1e-9 and the same model text.

## The math

- cards: under 4B one, under 9B two, else three; 3600 characters each; fix cards need score 14 and cover 0.55
- a method card fills a free slot for 4B+ only: score 22 (12 when no fix card matched)
- fusion: 1/(60 + keyword rank) + 1/(60 + vector rank)

## Not here

- the learned cards (MeridianLearn) that a turn adds after the pack's cards: their own station, with the learning
