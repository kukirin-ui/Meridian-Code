# Causes

From the causes the families proposed to the ones shown: the evidence guard, strongest first, at most three.

- Kind: converter · state: built · after: checks

## The code

src/main/java/meridian/fixer/causes, tested in src/test/java (CI: gradle test).

- Cause (HIGH only when a check confirmed it or the program stated it; stated is not confirmed), CauseRanker (a contradicting check that passed drops a cause; a HIGH cause without its required checks becomes MEDIUM and says why; nothing left is said as it).

## Where it was before

- apps/parallel/web/meridian-diag.js (CONF, analyse)
