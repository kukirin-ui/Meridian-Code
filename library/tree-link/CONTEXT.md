# Tree link

A stored library card in the Knowledge Tree: which cards become knowledge, the trust label they show, and how a card's Grade..Hash block is found, kept and merged.

- Kind: rule · state: built · after: card, kernel/trust

## The code

Taken from Core's LibCards.java (lines 275-503), bodies unchanged. Core's tests for it are its tests.

## The rules in numbers

- a sandbox pass is OBSERVED, never phone VERIFIED; only diagnose or user with tier verified is VERIFIED
- a shown label never goes down: the stronger of the card's and the library's (kernel/trust order)
