# System model

The system the diagnosis reasons from: components with priors and dependencies, aliases, templates and maps (mbd-system.json), and what can explain a failure or is cleared by a success.

- Kind: store · state: built · after: hitting-sets, kernel/json, kernel/jscompat

## From

apps/parallel/web/meridian-mbd.js (DEFAULT_SD, DEFAULT_PROBES, DEFAULT_PROBE_TEMPLATES, DEFAULT_REPAIRS (as data), Model, patternRegex, fill, mapLookup, libLookup, applyTree), rewritten in Java. fixer/mbd's MbdSameAsOldTest holds all three to the old engine.

## The math

- a failure of X: X and every ancestor (conflictScope); a success of X: X and the ancestors it exercises (exercisedScope)
