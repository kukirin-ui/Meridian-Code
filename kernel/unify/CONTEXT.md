# Unify

Anti-unification: two concrete fixes that worked become one rule with holes, kept only when the regression guard accepts it.

- Kind: converter · state: built · after: kernel/rust
  Two token lists go in and one pattern comes out. The rules it makes are kept by Core, not here. It keeps no file of its own, so nothing here can break.

## The code

Taken from Core's Kernel.java (Unify (lines 446-511)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- LCS alignment of two token lists; each differing run is one hole; accept: specificity >= min, matches every source, no counter-example

## In the Rust core (2026-12-19)

The same algorithm runs in Meridian's Rust core (`native/learning/src/unify.rs`, this station's test case kept there),
where Core uses it on the phone: rules mined from proven fixes with a hole map (each fixed-side hole filled by one
wrong-side hole, as Getafix does), held by a regression guard over every proven line of the language, then applied to
a failing program's lines (Rust ops `unifyRules`, `unifyFix`; Core: `fixer.rules`, and first among `fixer.candidates`).
The Java copy was removed on 2026-12-19 (the owner: one implementation); the Rust core is the one.
