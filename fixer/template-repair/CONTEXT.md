# Template repair

The repair loop: each candidate proven or refused by a real Sandbox run, a beam of 2 three levels deep over real progress, a budget of 40 runs (fewer for slow compiles); every run teaches the priors.

- Kind: service · state: built · after: templates, error-facts, program, kernel/jscompat · web after: kernel/page, library/search

## From

apps/parallel/web/meridian-repair.js (repair, budgetFor, errorFrom, reach, progress, better, lineSim, firstLoc, skillsFor, SK_*), rewritten in Java; the same answers, held by RepairSameAsOldTest (108 real generated cases in 9 languages, 81 repair loops).

## The numbers

- progress: more expected lines in order, a build error gone, or the same failure later in the same file; never a crash that only became a wrong output
- languages: Python, JavaScript, TypeScript, Bash, C, C++, Go, Rust, Lua, Ruby and Java each have a real repair in repairtriestest.js (a language that is not on the machine is named there); Kotlin has the patterns but no such proof yet
- lineSim = 0.9 x (exact words + 0.5 x number nearness) / words
- budget: cpp, rust, go 8/14/24/40 by size (5000/2500/1000 lines); c, typescript 20/30/40; else 40

## Not covered by the old answers yet

- The 60% rule (a level that found progress leaves 40% of the budget): none of the 81 recorded loops reached it, so the test cannot tell it from 70%. A multi-fault case with progress is needed in the golden file.
- The old engine could run 2 candidates at once; this one runs them one at a time (the old answers were recorded that way).

## Page

- `web/meridian-repair.js: the page side (template repair proven in the Sandbox), moved from Parallel's page unchanged.
