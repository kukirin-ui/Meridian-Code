# Model-based diagnosis

Consistency-based diagnosis from evidence: diagnoses with probabilities, the check that tells most (GDE), a repair only when confirmed, and all of it in words; Android's network measurements as evidence.

- Kind: service · state: built · after: system-model, hitting-sets, kernel/json, kernel/jscompat

## From

apps/parallel/web/meridian-mbd.js (session, observationsFromAndroidNet), rewritten in Java. fixer/mbd's MbdSameAsOldTest holds all three to the old engine.

## The math

- weight = prod p/(1-p) x locationWeight per located failure x (0.7 if a weak report is explained, 0.3 if not); normalised
- next check: the lowest expected entropy pf*H(fail) + (1-pf)*H(pass) (de Kleer and Williams 1987), a failure no suspect explains counted as noise 1 - prod(1-p)
- repair: top diagnosis p >= 0.8, the component known, a check confirmed it

## Page

- `web/meridian-mbd.js, meridian-mbd-tree.js: the page side (the model-based engine and the real dependency tree read with read-only commands), moved from Parallel's page unchanged.
