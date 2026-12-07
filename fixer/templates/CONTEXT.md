# Fix templates

Every candidate fix, cheapest and most likely first (TBar): error-tied patterns, then generic mutations on the ranked lines weighed by suspicion and what the patterns learned; Core lessons filter out what failed before; the learned priors.

- Kind: service · state: built · after: localize, error-facts, program, sbfl, kernel/jscompat, kernel/json

## From

apps/parallel/web/meridian-repair.js (the patterns (name, textNumber, import, syntax, closers, null, close, type, operator, invert, offByOne, return, args, unwrap, lone, widen, donor, replay), diffHunks, change, changeKey, lessonKeys, candidates, priors, learnedWeight, learn, seedFromCards, counted, learned), rewritten in Java; the same answers, held by RepairSameAsOldTest (108 real generated cases in 9 languages, 81 repair loops).

## The numbers

- generic score = suspicion x weight (operator 1, unwrap 0.95, invert 0.9, args 0.85, off-by-one 0.8, return 0.7, widen 0.4) / cost x learned weight, the k-th on a line / (1 + 0.35 k); donor 1.3
- learned weight = 2 (wins + 1) / (runs + 2); progress counts 0.5; past 400 runs both halve
- at most 400 candidates, each program once
