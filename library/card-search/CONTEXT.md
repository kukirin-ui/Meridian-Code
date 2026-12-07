# Card search

The fix library's search: query words (letters and digits, at most 12), the FTS MATCH text, and the score that ranks hits.

- Kind: rule · state: built · after: card

## The code

Taken from Core's LibCards.java (lines 154-208), bodies unchanged. Core's tests for it are its tests.

## The rules in numbers

- score = 10*hits/terms + sum(weight)/terms + 0.1*ln(1+count); weight 3 signature, 2 error text, 1.5 file, 1 code; a query word matches as a prefix
- no query: ln(1+count)
