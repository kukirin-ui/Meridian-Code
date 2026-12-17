# Reasoner: rules

## Dependencies and ownership

1. Use only the dependencies declared in `station.json`; Gradle and the repository station checker validate the graph.
2. The solver is pure Java. It does not own persistent storage, model calls, the Mind database or the strategy-arm lifecycle; those belong to its callers and declared dependencies.

## Its own

1. Return up to three ranked explanations and the best distinguishing check when the case provides usable candidates.
   Checked by: `ReasonerTest`.
2. Do not offer the same hypothesis twice in one solve cycle; respect the hop budget.
   Checked by: `ReasonerTest.explainsChecksAndNeverRepeats`.
3. Reuse the shared minimal-hitting-set and bandit implementations rather than implementing competing copies.
   Checked by: station dependency graph and `ReasonerTest`.
4. Preserve the historical solver results for the committed golden cases.
   Checked by: `ReasonerSameAsOldTest`.
5. Keep request/response adaptation separate from the solver.
   Checked by: `AdapterTest`.

## Commands

Run `gradle :core:reasoner:test`.

4. Reasoner solve is read-only and available in Survival recovery; learn is gated and serialized through the Knowledge database writer.
   Checked by: MindApiGateTest and ReasonApi source contract; Android integration test to be run.
