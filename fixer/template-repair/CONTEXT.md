# Template repair

The repair loop: each candidate proven or refused by a real Sandbox run, a beam of 2 three levels deep over real progress, a budget of 40 runs (80 for a small script, fewer for slow compiles); every run teaches the priors. For the owner's own programs two circles repair at the same time, the reader by the error and the prober by the program, and a duel on new inputs decides; one expert for each language; a school that repeats its tasks every day.

- Kind: service · state: built · after: templates, error-facts, program, kernel/jscompat · web after: kernel/page, library/search

## From

apps/parallel/web/meridian-repair.js (repair, budgetFor, errorFrom, reach, progress, better, lineSim, firstLoc, skillsFor, SK_*), rewritten in Java; the same answers, held by RepairSameAsOldTest (108 real generated cases in 9 languages, 81 repair loops).

## The numbers

- progress: more expected lines in order, a build error gone, or the same failure later in the same file; never a crash that only became a wrong output
- languages: Python, JavaScript, TypeScript, Bash, C, C++, Go, Rust, Lua, Ruby and Java each have a real repair in repairtriestest.js (a language that is not on the machine is named there); Kotlin has the patterns but no such proof yet
- lineSim = 0.9 x (exact words + 0.5 x number nearness) / words
- budget: cpp, rust, go 8/14/24/40 by size (5000/2500/1000 lines); c, typescript 20/30/40; else 40

## The parts on the page

- `meridian-repair.js` the loop; `candidates(case, error, circle)` asks first aid, then Core's or its own patterns, then the prober
- `meridian-firstaid.js` what an experienced programmer changes first; `meridian-experts.js` what only one language knows, one expert each (`MeridianRepair.expert(name, languages, fn)`)
- `meridian-prober.js` every part of the program turned over, without a look at the error
- `meridian-duel.js` two circles, attacks on new inputs, the judge; an attack gets 1.5 times what the passing run took plus 4 s
- the Program tab and the school that use them are in fixer/autofeed

Measured 26 and 27 December 2026 without a model. Six sets of small broken programs were written one after the other, each run before anything was changed for it. The programs the engine had not seen: 38 of 59, 22 of 49, 26 of 49, 24 of 43 and 9 of 34 repaired; of those with a second question, one repair was wrong, and it was handed over as open. The sets differ in how hard they are, so the numbers are not a trend. What each set taught was added, and all of them are now the school: 292 of 294, none wrong. `node tools/bench/fixer/run.js` runs it and fails under 90 %. A new language rule is worth little by itself; a new set shows what is still missing.

## Not covered by the old answers yet

- The 60% rule (a level that found progress leaves 40% of the budget): none of the 81 recorded loops reached it, so the test cannot tell it from 70%. A multi-fault case with progress is needed in the golden file.
- The old engine could run 2 candidates at once; this one runs them one at a time (the old answers were recorded that way).

## Page

- `web/meridian-repair.js: the page side (template repair proven in the Sandbox), moved from Parallel's page unchanged.
