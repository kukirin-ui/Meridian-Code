# Model repair

Asks a model for a fix in a fixed block form (a GBNF grammar), samples several and lets the Sandbox decide (Agentless: sample, then test).

- Kind: service · state: proposed · after: code-slice, ladder

## What the old code does

- Recognized in Parallel's fix step; the model calls themselves go through the engine (Core routes the job), not from here.

## Where it was before

- apps/parallel/web/meridian-diag-fix.js (prompt, gbnf, grammarFor, isGarbage, stripThink, unnumber, parseReply, tidy, wholeEnd, applyEdits, unusable, fixCandidates, fixCase)
