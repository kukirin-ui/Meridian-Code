# Model repair

Asks a line of the ladder for a fix in a fixed block form (a GBNF grammar), samples several and lets the Sandbox decide
(Agentless: sample, then test).

- Kind: service · state: built · after: code-slice, ladder, templates, kernel/jscompat, kernel/json

## The code

src/main/java/meridian/fixer/modelrepair, tested in src/test/java (CI: gradle test).

    Role        the three lines as data: 1 FIXER (job "fix"), 2 HELPER ("helper"), 3 JUDGE ("judge"); what each is told,
                how much of the library goes with it. One Repair asks all three.
    ModelJob    the port to the models: a job is asked, text comes back. Core's routing table picks the server; each port
                (8080, 8081, 8082 ...) has its own build and settings in its own engine station. The fixer never names a
                port, a model file or a setting.
    Repair      prepare(case, options): slice, regions, prompt, grammar, what already failed (never run again)
                candidates(case, n, options, stop): n replies one after the other at 0.2, 0.6, 0.9 (wide: up to 16,
                rising past the list); a patch already seen is kept once; stop(candidate) ends early (a Sandbox pass)
    Prompt      what a line is asked; Profile (a model that reasons, one made for code, its size); fit (the request
                against a line's declared context, nothing silently cut)
    Reply       the reply form both ways: the grammar, and reading a reply back (thinking, placeholders, copied line
                numbers, a missing header, another language, a cut-off block)
    Edits       bottom-up into the program, only inside the lines shown, lost indentation back, a repeated neighbour off

Knowledge (the library's cards) and Diagnose's reading of the error come in as a port and a function, so each can be
swapped. Nothing here runs a program or says a fix works: only the Sandbox does.

## Held to the old answers

golden.js loads the old meridian-diag-fix.js and meridian-repair.js as they are and drives them with a model that answers
from a list: 225 cases (all ten languages, one and two files, locked files, earlier attempts, Core's lessons, the three
lines), 3463 replies of every shape, the sampling ladder. RepairSameAsOldTest gives exactly the same prompts, grammars,
edits, reasons and candidates.

    node golden.js <clean-meridian>/apps/parallel/web ../code-slice/src/test/resources/cases.json.gz src/test/resources

## Left where it belongs

- Starting a line, waking it, its memory, its model file, its build and settings: the engine (each port its own station).
- The audit trail of each attempt: fixer/audit. The owner's training trace: core (learning).
- The online seat: Chat's, through Core, as one more server of the "fix" job.

## Where it was before

- apps/parallel/web/meridian-diag-fix.js (prompt, gbnf, grammarFor, isGarbage, stripThink, unnumber, parseReply, tidy, wholeEnd, applyEdits, unusable, fixCandidates, fixCase)
