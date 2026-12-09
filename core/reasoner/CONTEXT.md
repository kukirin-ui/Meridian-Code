# Reasoner

Reasoning without a model: the three likeliest explanations of a failure with their probabilities, and the one check that
best tells them apart; never the same idea twice.

- Kind: service · state: built · after: kernel/bandit, fixer/hitting-sets, kernel/json

## The code

src/main/java/meridian/core/reasoner, tested in src/test/java (CI: gradle test).

    Reasoner.solve(case, strategies, random)   case: the failure family, conflicts (each failing observation and the
                                               components it could blame), learned priors, the checks that can run, the
                                               attempts and how far each got, similar cases solved before, what was already
                                               offered, the hops left; strategies: a bandit arm per strategy for the family

Four strategies, ordered by Thompson sampling: analogy, diagnose (Reiter's minimal hitting sets, ranked with the priors),
recombine (two partial attempts that changed different places), probe (the check that most lowers the entropy of the
diagnoses per cost). Status: confident (0.8 or more), check, replan, exhausted. Pure: it reads and keeps nothing; the
caller finds the analogs, owns the arms and stores what the Sandbox says.

## Changed from the old code

- The minimal hitting sets come from fixer/hitting-sets (Reiter's HS-tree), not a second search of its own; the entropy
  too. The sets and their order are the same (smallest first, then by name); "incomplete" means the node budget ran out,
  as before.
- The arms are kernel/bandit's, the same algorithm the old Kernel had.

## Held to the old answers

golden/Golden.java runs Clean-Meridian's Reasoner.java and Kernel.java, compiled as they are, over 2000 random cases and
writes golden-reasoner.json; ReasonerSameAsOldTest must give exactly the same. The old ReasonerTest runs too, unchanged but
for the names.

    javac -d /tmp/old <old>/core/mind/Kernel.java <old>/core/mind/Reasoner.java golden/Golden.java
    java -cp /tmp/old com.meridian.core.mind.Golden > src/test/resources/golden-reasoner.json

## Where it was before

- apps/core/android/core/src/main/java/com/meridian/core/mind/Reasoner.java (whole); the adapter that fed it (Mind.reason)
  belongs to the Mind's stations.

- Adapter.java: mind.reason's JSON both ways (the old Core Mind.reason): solve with this phone's arms and the trusted
  analogs; learn returns the outcomes to record. Tested (AdapterTest).
- src/android ReasonApi: mind.reason in Core: the arms from the Mind, the analogs from Core's one search, Core's helper
  switch from core/settings; a verdict's outcomes go into the Mind as Core's.

