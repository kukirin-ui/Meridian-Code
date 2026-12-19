# Kernel

<!-- INVENTORY-BEGIN (tools/gen/genstations.py writes this block) -->
17 stations: 17 built. Built with no test yet: unify. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

The suite's shared learning and decision primitives, written once and used by every other area: trust and its scope,
which action to try (Beta-Bernoulli bandit, Thompson sampling), whether a metric moved (EWMA + CUSUM), text to numbers
(PATH abstraction, BM25, TF-IDF cosine, SimHash), the phone's week (rest window), whether upkeep runs now, proof before an
action and before a recipe, Survival Mode, anti-unification of fixes into guarded rules, and JSON.

From Core's Kernel.java (and PortRules/LibCards for JSON), bodies unchanged, one job per station; Core's KernelTest cases
are the stations' tests. Every other area takes these from here and keeps no copy of its own.
