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

## `81dced76` (the fix card, inspect, decompile) and `9e0f947e` (the overnight rung), reviewed at `b9a6b292`

Method as above: the real Coder, a real shell, a scripted model. The fix card was read from a stand-in
`MeridianLibrary.put`, with `MeridianRepair.change` loaded the way Parallel's page has it. Lines are at `b9a6b292`.

### 8. important, proved: the fix card records the first file the run changed, not the fix

- **Where:** `meridian-coder.js:2110` (`fixCard`) hands every changed file to `MeridianRepair.change`, which takes the
  first one that changed.
- **Input:** `main.py` calls `helpers.total`, which ignores `qty`. The model first adds a comment to `main.py`
  (`def total(items):  # order total`), then fixes `helpers.py`. The check passes.
- **What happens:** the card on the Library shelf is `main.py:4`, wrong `def total(items):`, fixed
  `def total(items):  # order total`, test = the project's check.
- **Why it matters:** Rust would mine "add a comment after `def total(items):`" as a proven fix for "the total ignores
  qty".
- **Suggested direction:** keep the change that the proof depends on. For each changed file, put it back alone; if the
  check then fails again, that file is part of the fix. Or, at least, the file Ochiai ranked first among the changed
  ones. A card should hold every file the proof needs, or none.

### 9. important, proved: a file the run created becomes a card whose "wrong" is empty

- **Where:** `:2110`. `op_orig` answers `existed: false, text: ""`, and the card is built from that.
- **Input:** the model writes a new `money.py` with the right `total` and changes `main.py` to import it.
- **What happens:** the card is `money.py:1`, wrong `""`, fixed the whole new file.
- **Why it matters:** a rule mined from an empty "wrong" matches nothing, or everything, and it was never a fix of a
  fault.
- **Suggested direction:** never make a card from a created file. Use the file where the old code was (here
  `main.py`), or skip the card.

### 10. important, proved: a check that passes before any change still gives a proven card

- **Where:** `:2141`. `proven = status done && turns && (checkOk || ...)`. Nothing asks that the check, or a
  reproduction, failed before the change.
- **Input:** `Check: echo PASS`, the task "add(2, 3) gives -1, it should be 5", the reproduction answered NONE. The model
  changes `a - b` to `a * b` (still wrong) and finishes.
- **What happens:** status `done`. A proven learned card, and a Library card: `calc.py:2`, wrong `return a - b`, fixed
  `return a * b`, test `echo PASS`.
- **Why it matters:** this is the weak check the task asks about. Any project whose check passes already (8 of the
  bench's 30) can put a wrong "proven" fix on the shelf, and Rust would mine `-` to `*`.
- **Suggested direction:** proven needs a failure that the change turned into a pass: the reproduction failed first, or
  the check failed first (`S.firstFail`). A check that passed before the change proves nothing about it.

### 11. holds, proved: Undo half-way

An edit to `a * b`, then Undo, then `a + b`: the card is wrong `a - b`, fixed `a + b`. `op_orig` takes the earliest
copy this run kept.

### 12. important, proved: `decompiled/` floods the map and the sources, and its tests count as judge files

- **Where:** coder.py's `SKIP` (`:82`) does not include `decompiled`. Only `op_compiled` skips it.
- **Input:** a project with `calc.py`, `lib.c` and `decompiled/app.jar/sources/com/x/` holding 40 generated classes
  plus `AddTest.java`.
- **What happens:** `op_map` and `op_sources` list 43 files, 41 of them decompiled. The ranked map the model reads is
  mostly decompiled code.
- **Source review:** `AddTest.java` has a test name, so `judgeSet` (`:1723`) treats it as a judge file, and edits to
  it are refused. A run that edits a decompiled file to "fix" it can make that file the card (finding 8).
- **Suggested direction:** add `decompiled` to `SKIP` for the map, sources, search and judge set. The model reads those
  files only when it asks for them by path. Never let a card name a file under `decompiled/`.

### 13. minor, proved: a damaged ELF looks like an empty one

- **Where:** `op_inspect` (`:374`). readelf's and nm's errors are dropped.
- **Input:** `trunc.so`, the first 40 bytes of a library.
- **What happens:** "ELF, 64-bit x86-64, shared library…, 0 KB · LIBRARIES IT NEEDS: none · SECTIONS: (empty) ·
  FUNCTIONS IT EXPORTS (nm, 0)".
- **Why it matters:** the model is told the file needs no libraries and exports nothing, when in truth it could not be
  read.
- **Suggested direction:** when readelf exits non-zero or prints "Error", say "readelf could not read it" and include
  its first error line.

### 14. minor, proved: an APK with only resources is offered for decompiling

- **Where:** `:374` (the line "decompile turns it into Java sources…") and `:435`.
- **Input:** `res-only.apk`: AndroidManifest.xml, res/, resources.arsc, no dex.
- **What happens:** inspect shows "0 dex, 0 classes" and still offers decompile. Decompile would fetch jadx (network,
  Java) and then fail with "jadx made no sources".
- **Suggested direction:** with no dex and no classes, say there is no code to decompile.

### Held under probing (inspect, decompile)

- A symlink that points outside the project: "outside the project folder", refused.
- A JAR with its class in the root: "packages: (no package)", fine.
- A file named `we ird'"name.jar`: read, and its decompile folder is made safe (`we_ird__name.jar`). jadx gets a list
  of arguments, not a shell line.
- A missing tool: named, with the `pkg install` line to run.
- A real 32-bit ARM library could not be built here (no cross compiler). `elf_head` reads class 1 and machine 40 as
  "32-bit ARM" (source review). A hand-damaged 32-bit header was named right, and then hit finding 13.

### 15. important, proved (contained by the feed): in the overnight layout the Coder may make `.meridian-expected` the fix

- **Where:** `fixer/autofeed/web/meridian-autofeed.js:303` (`coderFix`) writes `Check: sh .meridian-check.sh`.
  `judgeSet` (`meridian-coder.js:1723`) protects only files named on that line. `.meridian-expected` is read by the
  script, so it is not protected.
- **Input:** the same folder `coderFix` makes, with `prog.py` printing `hello` and the expected output `hello world`.
  Three sampled patches change `.meridian-expected` to `hello`.
- **What happens:** "Done: a patch the model wrote, chosen by the reproduction and the check (written 3 times)",
  changed `.meridian-expected`. The task text says "never change .meridian-expected", but nothing enforces it.
- **What contains it:** the feed reads back only the case's own files (`:324`), so this ends as "The Coder changed
  nothing", and no card is made. The run is still wasted, and the same gap exists in any project whose check script
  reads data files.
- **Suggested direction:** count every file the check script itself names as part of the judge (read the script, not
  only the Check line), or have `coderFix` pass the protected names to the session.

### 16. minor, proved for the quoting; source review for where paths come from: a case file name can run a command

- **Where:** `meridian-autofeed.js:314`. Each path goes into `mkdir -p "$(dirname "PATH")" && … > "PATH"`.
- **Input:** a path `x"; touch /tmp/pwned_meridian; echo "`. Run through `sh`, it created `/tmp/pwned_meridian`.
- **Where paths come from:** `MeridianGen.make` (`:216`). Whether a model can name a file there decides how serious this
  is.
- **Suggested direction:** pass paths base64-encoded too, as the texts already are, or refuse any path outside
  `[\w./-]`.

### 17. minor, source review: a right fix that adds a file fails the overnight verify

- **Where:** `:324`. Only the case's original paths are read back and handed to `SB.verify`.
- **What happens:** a Coder fix that moves code into a new file arrives at the Sandbox without that file.
- **Suggested direction:** read back every file the run changed or created (`st.changed`), the judge files excepted.

### Held: stopping, and the folder always removed

- Stopping: the feed checks `r.on` every 2 s and stops the session.
- The folder: both the success path and the failure path end in `gone()`, which removes it.
- This is source review, plus `codernighttest.js` passing.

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
