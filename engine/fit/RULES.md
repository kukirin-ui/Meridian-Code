# Fit: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. The same input gives the same output: no clock and no randomness unless they are passed in.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. The RAM a run needs, part for part (weights, KV, recurrent state, work buffers, speculative, streaming MoE), as the old Chat estimate  
   Checked by: MemoryTest.sameAsOld (fitEstimate, paramsOf, bytesPerToken and advOk cut from the old code unchanged, run in node; 3,000 models and settings)
2. A hybrid model keeps KV only on its attention layers and a fixed state on the rest  
   Checked by: MemoryTest.aHybridModelKeepsKvOnlyOnItsAttentionLayers
3. A conversation is fitted to the context as before: the oldest history first, then the last message's material, never below 160 characters  
   Checked by: MemoryTest.contextFitSameAsOld (1,500 conversations)
4. A model's size comes from the owner, the header, the name, the file, else 4 B  
   Checked by: MemoryTest.sizeFromTheNameThenTheFile
9. What must be in real RAM to start: weights the GPU copies (a MoE with --cpu-moe: its shared weights only), KV, state, buffers, speculative; mapped weights do not count; locked or unmapped, the whole file  
   Checked by: MemoryTest.aMappedMoeNeedsItsSharedWeightsInRamNotItsExperts, aDenseModelOnTheGpuNeedsItsWeightsInRam
10. One answer for the screen and the wake: FIT, TIGHT, NO_FIT or UNKNOWN; canStart follows from it and the owner's policy, never from the caller  
   Checked by: FitTest.tightStartsOnlyWhenTheOwnerAllowsIt, theOwnersCapIsTheBudgetWhenLower
11. Real RAM only: mapped weights are reported, not counted; virtual RAM never carries the model, only the margin for the other apps (1,024 MB, or 256 with 4 GB of it free); the 2026-12-07 MoE on 8080 fits at 6,087 MB free  
   Checked by: FitTest.theMoeThatTheOldWakeRefusedFits, theOtherAppsMoveIntoVirtualRam, lockedOrUnmappedTheWholeFileCounts, aDenseModelOnTheGpuCountsItsWeights
12. What is not known is said, never guessed: no header, no size, a GPU MoE's unknown shared part, no memory reading give UNKNOWN  
   Checked by: FitTest.whatIsNotKnownIsSaidNeverGuessed, MemoryTest.aMappedMoeNeedsItsSharedWeightsInRamNotItsExperts
13. The phone's decide.sh decides as Fit.status  
   Checked by: FitTest.thePhonesScriptDecidesAsFitStatus (4,000 random cases and the edges)
14. A MoE's expert part is the old MoE card's wherever the card had a real basis  
   Checked by: FitTest.theExpertsPartIsTheMoeCardsWhereTheCardHadABasis (moe.js cut unchanged, run in node)

