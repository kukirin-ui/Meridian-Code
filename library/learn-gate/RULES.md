# Learn gate: rules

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

1. Decides as the old gate did on every card: allowed or held, the same reason, the same count of independent domains  
   Checked by: LearnGateTest.sameAsOld (the old gate compiled unchanged, 6,000 random cards)
2. A learned card needs two independent registrable domains; subdomains of one domain are one source  
   Checked by: LearnGateTest.oneSourceSubdomainsDuplicatesAndBadUrlsAreHeld
3. Every answer of a card's questions is word for word in its source excerpt  
   Checked by: LearnGateTest.qaCardsOutsideTheRulesAreHeld
4. A card that passes is SOURCE, never VERIFIED: agreement is evidence, not proof  
   Checked by: LearnGateTest.twoRegistrableDomainsPassButAreNotVerified
