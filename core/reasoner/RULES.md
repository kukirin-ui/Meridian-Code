# Reasoner: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Gives the three likeliest explanations with probabilities and the one check that best tells them apart, and never asks the same check twice.  
   Checked by: gradle :core:reasoner:test (ReasonerTest explainsChecksAndNeverRepeats)
2. Recombines partial fixes and learns which strategy pays.  
   Checked by: gradle :core:reasoner:test (ReasonerTest recombinesPartialFixesAndLearnsWhichStrategyPays; AdapterTest solveAndLearn)
3. Answers as the old reasoner did.  
   Checked by: gradle :core:reasoner:test (ReasonerSameAsOldTest)
