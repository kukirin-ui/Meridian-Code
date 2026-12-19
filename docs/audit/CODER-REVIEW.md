# Coder review (CLAUDE2-TASKS-1, step 4)

The second Claude's independent review of the Coder (`agent/coder/web/meridian-coder.js`). I did not write this code.
The Coder is not changed here; the first Claude fixes from this report.

Reviewed: every commit touching `agent/coder` from `9006468b` through `6b87b208`:

- `9006468b`: Coder reproduces the problem first, and that program judges the run
- `decf56c8`: the reproduction is guarded by any name
- `b9a148eb`, `ba96af9c`, `fb85ff93`, `44130a23`, `2cae2a59`: the security tests and report (GROK-TASKS-3, `docs/audit/CODER-SECURITY.md`)
- `be89a101`: the Coder's run, live, on the knowledge tree's graph
- `6b87b208`: the Coder tries the family's learned fixes before a model edits; each run has its own undo folders
- `536adc3c`: the Coder's map is ranked by the family's one PageRank (fixer/code's repoMap). I read it. It is
  exercised by every bench run, since run.js now loads fixer/code the way Parallel's page does: `mapRanked` is true in
  the results. No defect found. One note: the `sources` op sends up to 600 KB of project text through the shell for
  each run, which matters for big projects on the phone.

Method: I read the source. Each finding marked "proved" was run against the real Coder: coder.py in a real shell, a
scripted model, the same way as `agent/coder/test/codertest.js`. Line numbers are at `6b87b208`, except finding 0, whose line is at `536adc3c` (1568), where it is unchanged.
The security findings already in `CODER-SECURITY.md` are not repeated here.

Rechecked at `82023f55` (SWE-agent's viewer) and `441dea28` (the rewrite-attack tests). Those two were not reviewed
line by line. Findings 0 to 4 still reproduce there, with the same inputs, and benchtest.js passes.

## Findings

### 0. important (the most serious), proved: a learned fix rewrote the project's test so the check passes, and the run says Done

- **Where:** `meridian-coder.js:1568` (at `536adc3c`; 1521 at `6b87b208`), the filter in `suspects()`. Its test-file pattern is `test_*`, `*_test.*`,
  `*.test.*` and `*Test.java`. It misses `test.sh`, `tests.py`, `check.sh`, and any script the `Check:` line runs.
  `learned()` then lets fixer/template-repair rewrite such a file, and `judge()` accepts the change once that same check
  passes.
- **Input:** the bench case `sh03-lastn`, its check `sh test.sh`, run with a model that only answers NONE and finish.
  - The learned fix "`||` changed to `&&`" was applied to `test.sh`: `[ "$out" = ... ] && { echo "got: $out"; exit 1; }`.
  - The check then passes for any output. The run ended `done`, "Done: a learned fix, no model edit", changed:
    `["test.sh"]`.
  - The hidden `verify.sh` says not resolved: `lastn.sh` still prints 2 lines.
  - On the phone this would also be saved as a proven card (the check passed after a change), so the family would learn
    a fix that disables tests.
- **Wider point (source review):** nothing stops the model either from editing the files the check runs. Only the
  program reproduction is guarded (`isRepro`). When the failing check is the reproduction (`by: "check"`), the judge's
  own files are open to edits.
- **Suggested direction:**
  - Treat every file the `Check:` command names, and every test file the locate step ran, as part of the judge.
  - Refuse edits to them, from learned fixes and from the model, the way `meridian_repro.*` is refused.
  - Or at least never accept a learned fix or a card whose diff touches them.
- **Bench evidence:** with a model that does nothing, the whole bench gives `resolved 4/30 (python 1/10, js 1/8, shell
  1/4, java 0/4, c 1/4)`.
  - Learned fixes alone resolved c01-digit, js01-adult, py09-chunks and sh01-max.
  - The fifth learned "fix" was this test edit.

### 1. important, proved: a bug that is itself a NameError, ReferenceError or SyntaxError can never be reproduced

- **Where:** `meridian-coder.js:1191` (`REPRO_BROKEN`), used at `:1502`.
- **What goes wrong:** a reproduction whose output matches `REPRO_BROKEN` anywhere is "the wrong reason", even when that
  error is the bug the task names. The pattern takes in `NameError: name 'x' is not defined`, `ReferenceError` and
  `SyntaxError`. These are ordinary runtime bugs in the project's own code: a misspelt variable, a `JSON.parse` that
  throws. Both tries are refused, and the run goes on with no reproduction. A check that passes already then lets the
  model finish without proving anything.
- **Input 1:** `geo.py` is `def area(w, h): return w * hieght`, the check only covers `perim`, and the task is
  "area(2, 3) crashes, it should be 6". The repro is `import geo; assert geo.area(2, 3) == 6`.
  Result: `{"none":"two tries did not reproduce it"}`, logged "it failed for the wrong reason (it could not load or run
  the code)", twice.
- **Input 2:** `config.js` is `return JSON.parse(text)`, there is no check, and the task is "parseConfig crashes on a
  broken config file; it should return {}". The repro is `parseConfig('{oops')`, which throws a `SyntaxError` from
  `JSON.parse`. Result: `{"none":"two tries did not reproduce it"}`.
- **In the bench:** js05-config is this bug class (its check fails, so it is reproduced by the check; without a check
  it would not be).
- **Suggested direction (for the first Claude to decide):** tell "could not load" apart from "loaded, then failed".
  - Only an error raised while importing or requiring the project counts as the wrong reason: `ModuleNotFoundError`,
    `ImportError`, `Cannot find module`, or a SyntaxError whose file is the repro itself.
  - An error raised inside the project's code after loading is the bug. Python's traceback names the file, and V8's stack
    does too.

### 2. important, proved: in "Ask before every change", learned fixes write the owner's files with no diff and no edit Allow

- **Where:** `meridian-coder.js:1555` (`permit("run", {}, "Try N learned fixes ...")`), then `op("write", ...)` for
  each candidate.
- **What goes wrong:** the owner's default mode promises that every edit waits for Allow with its diff (CONTEXT.md,
  Permissions). Here one Allow of kind `run`, with an empty preview and only a count in the title, lets up to 8 candidates
  rewrite project files.
  - A losing candidate is put back.
  - A winning one stays, and the owner never saw its diff before it was written.
- **Input:** `calc.py` with `return a - b`, a failing check, a stand-in repair engine (`MeridianPage.need("repair")`)
  with one candidate (`return a + b`), mode `"ask"`, and every pending action allowed.
  - The owner was asked three times, all of kind `run`.
  - None had a preview: the check, "each test alone", and "Try 1 learned fixes".
  - `calc.py` was then rewritten.
- **Suggested direction:** ask with kind `edit` and the candidates' diffs as the preview, or keep the learned fixes out of
  `"ask"` mode. Either way, say on the card that files will change.
- **Nit at the same line:** the title reads "unless the check pass" (should be "passes").

### 3. important, proved: a check that cannot run at all is taken as the reproduction

- **Where:** `meridian-coder.js:1463-1466`.
- **What goes wrong:** any failing check becomes the reproduction (`by: "check"`), whatever the reason it fails. When
  the check cannot run, the model is told the task is done when it passes. That can never happen, and the run burns every
  turn.
  - Typical causes: a test runner that is not installed in Termux (`python3 -m pytest` with no pytest), a missing compiler.
  - The program reproduction gets a "wrong reason" check (finding 1), but the check does not.
- **Input:** `Check: python3 -m no_such_test_runner`, task "add(2, 3) gives -1, it should be 5", `maxTurns: 3`.
  Result: `repro {"by":"check","state":"fails"}`, status `failed`, "Stopped after 3 turns without finishing".
- **Suggested direction:** run the same could-not-run test on the check's output, without the false positives of
  finding 1. When it matches, tell the owner the check cannot run here and fall back to writing a reproduction.

### 4. minor, proved: learned fixes get an empty failure text when the failing check is the reproduction

- **Where:** `meridian-coder.js:1539`.
- **What goes wrong:** `failing = S.repro.state === "fails" ? (S.repro.before || "") : ...`. A check reproduction
  (`by: "check"`) has state `"fails"` but no `before`, so the fix engine gets `{ text: "", exit: 1 }` instead of the
  check's output, which is in `S.lastCheck.out`. Rules that match on the error message can never fire.
- **Input:** the same project as finding 2. The spy on `candidates(prog, fail)` printed
  `failure text given to the fix engine: {"text":"","exit":1}`.
- **Suggested direction:** for `by: "check"`, use `S.lastCheck.out`.

### 5. minor, source review only: a reproduction reply without a PATH line is run as Python

- **Where:** `meridian-coder.js:1196`.
- **What goes wrong:** when the model leaves out `PATH:`, the file defaults to `meridian_repro.py`. A JavaScript project's
  program is then run by `python3` and fails with a SyntaxError. Through finding 1 that is "the wrong reason", so it
  costs a try with misleading feedback.
- **Input (not run):** the reply `<<<<<<< CONTENT\nconst m = require('./max.js') ...\n>>>>>>> END` with no PATH.
- **Suggested direction:** default the extension to the project's main language (the map already knows it), or ask for
  the PATH again.

## Recheck at `af79bcf4` (the fixes) and `8c559e1d` (step 1d: sampled patches with a vote)

Every proof above was run again, with its stand-in answering step 1d's patch prompt with "no patch".

- **0 fixed.** sh03-lastn with a do-nothing model: the learned fix is now "`- 1` removed" in `lastn.sh`. The hidden
  judge says resolved, and `test.sh` is untouched.
- **1 fixed.** Both repros are now accepted, and both fail for the bug:
  - geo.py: `NameError: name 'hieght' is not defined`, raised inside `area`;
  - config.js: `SyntaxError ... at JSON.parse`, raised inside `parseConfig`.
- **2 fixed.** The Allow for learned fixes is now kind `edit`. Its preview lists each candidate's diff, for example
  "op-swap: swap - for + / calc.py:2 / -    return a - b / +    return a + b". The sampled patches are shown the same
  way ("1. (written 2 times) calc.py -    total = total * b +    total = total + b").
- **3 fixed.** `Check: python3 -m no_such_test_runner` is no longer the reproduction (`repro {"none": ...}`).
- **4 fixed.** The fix engine now gets the check's output (the AssertionError traceback), not "".
- **5:** source review only, not rerun.
- **Step 1d held under probing:**
  - Three samples, two of them the same fix: voted ×2, applied, judged ok, and the run ends "Done: a patch the model
    wrote, chosen by the reproduction and the check (written 2 times)".
  - Three samples that only weaken `test_calc.py`'s assert: all dropped. The test file stays intact, and the run goes on
    to the agent loop.

### 6. important, proved (new): any task that says "test" lets the model rewrite the tests

- **Where:** `meridian-coder.js:1555`, `taskAllows`: `/\btests?\b/i.test(S.task)`. One word anywhere in the task
  unlocks every judge file for the model's edits. That is the same hole as finding 0, opened again by ordinary phrasing.
- **Input:** `calc.py`'s `add` multiplies, and `test_calc.py` asserts `add(2, 3) == 5`. The task is "add(2, 3) gives 6
  and the test fails, it should be 5". The model's only edit replaces the assert with `self.assertTrue(True)`.
  - Result: status `done`, "Done: test passes". `test_calc.py` is changed, and `calc.py` is not fixed.
- **Why it matters:** owners describe bugs through their tests all the time ("the test fails", "tests are red").
- **Suggested direction:**
  - Unlock a judge file only when the task names that file, or asks to change tests ("fix the test", "update the
    test", "add a test").
  - Even then, require that the code the test covers passes the check unchanged before a weaker assert is accepted.
  - Or never accept a change that only touches judge files as "done".

### 7. important, proved (new, from af79bcf4's fix for finding 0): the code the check compiles is treated as a test, so it can never be fixed

- **Where:** `meridian-coder.js:1545-1553`, `judgeSet()`. Every word of the `Check:` line that has a dot or a slash and
  names a project file becomes a judge file. In `cc -o t_test test_lib.c lib.c && ./t_test` that includes `lib.c`,
  the code under test.
  - From then on, learned fixes skip it (`suspects()` filters `isJudge`).
  - Sampled patches to it are dropped.
  - The model's edits to it are refused.
- **Input:** the bench case c01-digit. The model's correct edit (`c > '0'` to `c >= '0'` in `lib.c`) got "edit
  refused: lib.c is part of the check (a test, or a file the check runs)". The same fix as a sampled patch was dropped
  too.
  - The run ended `failed`, "The model asked for the same thing five times".
  - Before af79bcf4 a learned fix resolved this case by itself.
- **Reach:** any check that names the program it builds or runs. In the bench that is all four C cases (`... lib.c`).
  Outside it: `javac Foo.java FooTest.java`, `python3 app.py --selftest`, `gcc main.c util.c`, `node server.js --check`.
  The bench's Java checks use `*.java` and are not hit.
- **Suggested direction:** count a file as the judge only when it is a test by name (TESTNAME), or holds the tests the
  locate step ran (`S.testFiles`), or is a script that the check runs as the whole command (`sh test.sh`). Not a file
  that is merely an argument the check compiles or imports.

## Whole bench, do-nothing model, at af79bcf4 + 8c559e1d (task step 3)

The model answers "no patch", NONE and finish; every run is a real shell.
`resolved 4/30 (python 1/10, js 1/8, shell 2/4, java 0/4, c 0/4) · reproduced 4 · median turns 1 · median 1 s`.

- Resolved by learned fixes alone: js01-adult, py09-chunks, sh01-max, and sh03-lastn (now with the right fix, `- 1`
  removed in `lastn.sh`).
- Before the fixes: also 4/30, but with c01-digit and the bad sh03 test edit.
- c01-digit is lost now through finding 7. With finding 7 fixed, the do-nothing bench should reach 5/30.

## What held (run, not only read)

- A changed reproduction is put back before it judges, and edits to it are refused under every name (codertest 8, 8c).
- The bench's scripted runs went end to end without a fault.
  - js02-range: the check passes, so the repro was written. It failed first, and a learned fix (`<` to `<=`) made it
    pass before any model edit. The hidden judge agreed.
  - py01-mean: the failing check was the reproduction, and the model's edit fixed it.
  - sh04-greet: the run said Done with no change. The Coder reported Done, and only the hidden judge showed it was not
    resolved.
  - See `tools/bench/coder/test/benchtest.js`.
- That last case is worth noting as a design point, not a defect. With no check, a NONE reproduction and no change,
  the Coder ends `done`.
  - The bench's `status` and `resolved` disagree there by design: the Coder trusted the model's finish.
  - The question for the owner is whether a run with no check, no reproduction and no change should end "done" or
    "nothing proven".

## Questions outside my files

1. `tools/bench/coder/test/benchtest.js` is not a station test, so `node tools/check/test_stations.js` and check.py do
   not run it. Should the bench become a station (`tools/bench/coder/station.json`), or stay a separate command?
2. `run.js` sends the judge job to `--judge-url` (default: the same as `--url`). On the phone the judge is 8082. Should
   the runner instead ask Core's router, through `meridian-jobs.js`, as the page does? That needs Core running in Termux
   during the bench.
