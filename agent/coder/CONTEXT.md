# Coder

Parallel's Coder page. Write new is Code on request (fixer/code), moved here from the Fixer page; Parallel's generator
block hands its card in (window.coderCodeCard) and keeps painting and binding it. Work on a project is an agent that
changes a project folder in Termux the way a coding agent does.

- Kind: service · state: built · after: - · web after: bus/ports, kernel/clock, kernel/model-tools, kernel/page, library/search, media/diagram

## How a run goes

1. Gather, no model: the project's notes file (MERIDIAN.md, else AGENTS.md or CLAUDE.md) and its "Check: <command>"
   line, a map of the source files with their definitions, the files the task's words point at, Core's knowledge cards
   for the task (knowledge.find), and the check's result before anything changes.
1b. Reproduce: before anything changes, a program that shows the problem. A check that fails at the start is that
   program already. Else the model writes meridian_repro.<ext> in the project folder (Python, JavaScript, shell, Ruby,
   Lua by its extension; any other language with a RUN line); it runs and must fail now, and fail for the problem, not
   because it cannot load the code (an import or syntax error is the wrong reason). Two tries with the reason, then the
   run goes on without it; NONE when no program can check the task. Writing and running it wait for Allow like any
   change. It is the judge: the model may not edit it, one changed by a command is put back, finish runs it before the
   check, and the run removes it at the end (coder.py's undo of turn 0, so the owner's Undo never touches it). With no
   check, a reproduction that passes after the change is the proof for a card; the card keeps its text.
1b2. Diagnosis: when a check fails, the Fixer reads the failure (repair.diagnose: no model, nothing changed) and its kind, cause
   and what to do stand under the output the model reads, once per failure.
1c. Learned fixes: when something fails now, the family's fix engine (fixer/template-repair through the page as
   "repair": Core's templates and the Rust rules mined from proven cards; the page's copy without Core) offers rewrites
   of the suspect files. One Allow for the batch; each is written, judged by the reproduction and the check, and put
   back unless both pass. One that passes ends the run with no model edit; none passing, the model hears what was tried.
1d. Patches: still failing, the model writes 3 patches at once (no tools; temperatures 0.2, 0.7, 1.0 until 6 results
   are in for this model, then the three knowledge.choose puts first) from the task,
   the failing output, the ranked lines and the suspect code. A patch to a test or the reproduction is dropped; the
   same patch written twice (spacing aside) is one candidate that counts more; most votes, then the smallest, go first.
   One Allow; each is applied, judged by the reproduction and the check, put back unless both pass. One that passes
   ends the run (the judge still reviews); none, and the agent loop starts, told what was tried (Agentless: sample,
   then validate; its majority vote).
2. Plan: the router's agent job writes 2 to 6 steps; they are the task list (tick marks one done).
2b. Where it fails: when the check fails at the start, each test runs alone and the lines the failing tests run are
   ranked with Ochiai (MeridianStruct.ochiai, the family's one formula, library/search). Python: test_* functions and
   TestCase methods in test_*.py or *_test.py, traced with sys.settrace. JavaScript: each *.test.js file (or a file under
   test/), with V8's own coverage. The same ranking when that language's own tool is installed: TypeScript (node runs the
   test and V8 records the lines), C and C++ (gcov), Java (the JDK debugger, one line at a time, a *Test.java with a main),
   shell (bash -x), Go (go test -coverprofile), Ruby (Coverage), Lua (debug.sethook). A missing tool adds no line and is
   not a fault. The model gets the ranked lines before it reads anything, and can ask again with locate. A ranked line is
   where to look, not proof of the cause.
   The map the model reads is in the order of fixer/code's repoMap (PageRank over who uses whose names; half the whole
   project, half toward the task's files), cut to a budget; coder.py's own map keeps its form for Diagram and Classes.
   read is SWE-agent's viewer: a window of 100 lines for a model of 16k context or less, 200 above; the lines above and
   below are counted, and a file with a ranked line opens around its most suspect line. Each run has its own undo folders.
3. Work: one tool call per turn in a plain text form (an optional WHY line, TOOL: name, fields; an edit is a SEARCH/REPLACE
   block). The tools are described once, in kernel/model-tools (meridian-tools.js form): from that one description come the words
   the model reads, how its reply is read and the grammar. The Coder's own: map, list, read, search, find, uses, locate,
   inspect, decompile, edit, write, run, check, tick, ask, finish. The family's, when this app reaches their engines: look_up
   (this phone's library first, the web only by the owner's switches), read_page, run_code (the Sandbox, outside the project)
   and calculate. After a web page's words a command the model thinks of waits for the owner, whatever he chose before; the
   project's own check does not. What this does not stop: an edit is still made in "all automatic", and the check runs it. The
   overnight feed's scratch copies get run_code and calculate only: nobody is there to answer.
4. Check: finish is accepted only when the check passes after the last change; else the result goes back to the model.
5. Review: the judge job reads the diff and says OK or its concern. The outcome goes to Core (evr.outcome).

## Why it is built this way (researched 2026-12-12)

- The system does what it can decide itself, the model only what it cannot. Agentless (Xia et al., 2024) resolves more
  with a fixed localize, repair, validate path than the agents of its time, without letting the model choose actions;
  weak local models gain the most from this. So gathering, localizing and checking need no model here.
- Reproduce first (Agentless 1.5): a generated reproduction test that fails before and passes after decides between
  patches far better than the repository's own tests alone, which often do not cover the reported problem. The rule
  that it must fail now, for the right reason, comes from the same work (a test that passes already shows nothing).
- Our own text form, not llama.cpp's tool templates: those break with some local models (Qwen 3.5's template and
  llama-server, issue 19872), and code inside JSON comes out worse (Aider, 2024); a hard JSON schema cost a 1.5B model 43
  points of right calls (The Constraint Tax, arXiv 2605.26128). On a llama.cpp port a GBNF grammar holds the reply to the
  form: each tool with its own fields, and it ends where the call ends, so no time goes into an invented result. One WHY line
  may come first: a short thought before the form gives the reasoning back (arXiv 2601.07525), and the owner sees it on the
  Allow card. A server that refuses the grammar is asked again without it, once, and the run goes on.
- SEARCH/REPLACE edits (Aider's default format), with Aider's fallback that ignores indentation and trailing spaces and
  gives the file's indentation back. An edit must match exactly one place.
- An edit that breaks the file's syntax is put back at once (SWE-agent's linter guard); search answers are short lines
  (SWE-agent found more context per match confuses the model). The file's own tool is used when it is installed
  (Python, JSON, node, sh, javac, gcc or clang, g++, gofmt, rustc, ruby, luac, php, tsc, kotlinc). A missing tool is
  not a fault, and no parser is invented.
- Old tool results are shortened when the conversation grows past the budget, without a model.

## Models

agent: 8080 (the main model, the MoE) first, else 8081; plans and edits. judge: 8082; reviews. The page names jobs, never
ports; Core is asked through meridian-jobs.js (phone/termux-jobs), the family's one way. A turn may answer up to what the
model's context leaves, at most MeridianJobs.ANSWER (65536 tokens, the family ceiling); the conversation is kept to about
60 % of the context Chat's engine record declares (prm.engine ctx), at most 64k. A big model and a second big one do not fit in 12 GB together; Core's
Fit and Residency decide what runs.

## Files

coder.py (inside meridian-coder.js, so there is one copy) is installed by the page into ~/.meridian/cache/agent-coder/
when missing or changed (named by a hash of its text). Undo copies: ~/.meridian/state/agent-coder/undo/<project>/<turn>.
It touches only the project folder (inside home or shared storage, never home itself); paths that leave it are refused.
Commands run with PYTHONDONTWRITEBYTECODE, so a check never runs stale bytecode after a same-size edit.

## Permissions

Ask before every change (default): edits and commands wait for Allow with the diff or the command shown. Edits
automatic: commands still wait. All automatic: nothing waits. Reading never waits. Every change can be undone.

## Learning

Every run's outcome goes to Core (MeridianMind.outcome, learner parallel, action coder:run). A run that changed something
and then passed the project's own check is saved as a proven card (MeridianLearn.save: the task, the summary and the
diff, the check as evidence, the second model's review). The same run also puts the fix itself on the shelf the Fixer,
Code on request and the overnight feed use (MeridianLibrary.put, kind fix, tier proven): the smallest changed span of the
file as it was before this run and as it is now (coder.py orig and raw, MeridianRepair.change), the failure it fixed and
the test that proves it. That is the shelf Rust mines rules from (fixer.mineTemplates needs wrong, fixed and proven), so
what the Coder fixes can become a rule the Fixer and the Coder's learned-fixes step both use. The learned card is text
for a model; the fix card is what rules are made from. A run with no check, or with nothing changed, saves neither and
says why.

## Reverse engineering

For a project whose code is compiled (an APK, a JAR, a DEX, a class file, an ELF program or library), gather names the
compiled files, and the model has two more tools. inspect reads one without changing anything: an ELF's header (read in
Python, no tool), the libraries it needs and its sections (readelf), its functions (nm, and radare2's analysis when
installed) and the text inside; an APK's or JAR's parts (dex files, classes, native libraries per ABI, packages).
decompile asks first like a command: an APK, JAR or DEX becomes Java sources in decompiled/<name>/ (jadx), which the
rest of the Coder then maps, searches and reads like any file; one function of an ELF becomes radare2's pseudo-C (a
reading aid, not compilable source). jadx is not a Termux package: the first decompile fetches its newest release from
github.com/skylot/jadx into ~/.meridian/tools/jadx and keeps it only when it matches GitHub's own SHA-256 of the file
(it needs Java: openjdk-21). binutils and radare2 are ordinary Termux packages (Setup's packages.json, the Coder asks
first). Only files inside the project folder: the owner's own apps, or ones he may take apart.

## Not done

- No coverage ranking for Rust (its profile needs llvm-cov, which is not assumed), Kotlin, PHP, or a test that is not
  named the way locate looks. For those the check's output still goes to the model. A missing tool is not a fault.
- Not run on the phone: tested with a real shell and a scripted model (codertest.js).
- jadx's download and radare2 are not run here (no network to GitHub's API in the test box, no radare2): decompile is
  tested with a stand-in jadx, inspect with the real readelf and nm.

## build.project

Another engine or app asks for a run with build.project (projectAsk in web/meridian-coder.js). It is the page's own run, with its Allow, Stop
and Undo; an asker cannot switch Allow off for the owner's folders, and an ask of another app always waits for the owner. The
overnight feed's scratch copies (~/meridian-sandbox/coder/) keep "all". Test: test/projectasktest.js.

**Edits** go in through `native/edit` (Rust, written by the Grok agent; Core carries it). It finds the place also when the model
did not copy it exactly, and writes only what the edit changes: a number or a line the model got wrong stays as the file has it.
What it cannot decide it refuses, with the file's own lines, so the model can correct itself. The language's own tool judges the
syntax and Undo stays the Coder's. Without the editor (an older Core) the old rule stands: exact, or indentation ignored.
