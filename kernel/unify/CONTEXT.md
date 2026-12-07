# Unify

Anti-unification: two concrete fixes that worked become one rule with holes, kept only when the regression guard accepts it.

- Kind: service · state: built · after: text

## The code

Taken from Core's Kernel.java (Unify (lines 446-511)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- LCS alignment of two token lists; each differing run is one hole; accept: specificity >= min, matches every source, no counter-example
