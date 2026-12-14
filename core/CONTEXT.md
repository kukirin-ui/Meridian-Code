# Core

<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->
7 stations: 6 built, 1 merged. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

Learning and storage for the whole family: the one Knowledge Tree (Mind), what each learner did and how it went, the Trust
Ledger, the cards the models learn, and reasoning without a model. Every app reads and writes knowledge here; no app keeps
a second database of record.

Stations are written one by one, each against its own contract, none connected yet; how they are laid out and wired comes
after all of them are written.

## Built on

- kernel: bandit arms, trust labels, proof, unify, text (BM25, TF-IDF, SimHash), detector, rhythm, care, health
- library: what a card is, its search, the knowledge pack
- fixer/hitting-sets: minimal hitting sets and entropy (shared with fixer/mbd; general enough to belong in kernel, a
  question for the layout step)

## Build

    gradle test                      every station with code
    python3 tools/check/check.py           every station complete, ORDER current
