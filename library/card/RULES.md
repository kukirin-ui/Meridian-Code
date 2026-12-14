# Card rules: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. A malformed card or lesson is refused; Core sets id, app and count; stored JSON reads back.  
   Checked by: gradle :library:card:test (CardRulesTest malformedCardsAreRefused, lessonsAreCheckedLikeCards, coreSetsIdAppAndCount, storedJsonReadsBack)
2. The same language, signature and fixed text is one card; a merge counts, keeps the newest text and the knowledge link; three independent solutions stay three.  
   Checked by: gradle :library:card:test (CardRulesTest sameLangSignatureAndFixedTextIsTheSameCard, mergeCountsAndKeepsTheNewestText, mergeKeepsTheKnowledgeLink, threeIndependentProvenSolutionsForOneErrorRemainThreeCards)
3. A sandbox pass never becomes phone-verified; a generator cannot promote a fix to verified.  
   Checked by: gradle :library:card:test (CardKnowledgeTest)
