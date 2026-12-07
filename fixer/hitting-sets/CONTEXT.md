# Hitting sets

Every minimal set of components that has a member in every conflict (Reiter's HS-tree with closing and reuse), and the entropy of a distribution.

- Kind: service · state: built · after: none

## From

apps/parallel/web/meridian-mbd.js (minimiseConflicts, hittingSets, entropy), rewritten in Java. fixer/mbd's MbdSameAsOldTest holds all three to the old engine.

## The math

- conflicts deduplicated and subset-minimised first, so Reiter's pruning never fires (Greiner, Smith and Wilkerson 1989)
- breadth first: diagnoses by increasing size; bounded by maxCard 4 and 50000 nodes
- H = -sum q log2 q over weights normalised to 1
