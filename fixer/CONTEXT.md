# Fixer

<!-- INVENTORY-BEGIN (tools/genstations.py writes this block) -->
28 stations: 21 built, 6 planned, 1 proposed. The full list with evidence is in docs/INVENTORY.md.
<!-- INVENTORY-END -->

Finds why something failed and offers fixes, smallest first, the way a technician works: evidence, what kind of failure
it is, read-only checks, causes ranked by what the checks proved, a ladder of fixes, and proof before a fix becomes a
recipe. It never guesses a fix from one matching line, and nothing runs by itself.

The counts above are generated from the stations (tools/genstations.py) and checked on every push; they replace the
hand-typed "12 stations: 8 built, 4 proposed", which had gone stale. ORDER lists the stations by what each needs first.

## Methods it is built on

- Evidence first, missing evidence listed, never invented; secrets removed before anything reads the text (evidence).
- Issue grouping as Sentry does it: own stack frames, else error type and message, else the message without its
  parameters (fingerprint). https://docs.sentry.io/concepts/data-management/event-grouping/
- Kepner-Tregoe Problem Analysis for failures no family knows: IS / IS NOT, distinctions, a cause must explain every IS
  and every IS NOT (isisnot). https://kepner-tregoe.com/app/uploads/2021/09/Chapter-02_New-Rational-Manager.pdf
- Zeller's delta debugging (ddmin) to shrink a failing program or configuration to a 1-minimal one (ddmin).
  https://www.st.cs.uni-saarland.de/papers/tse2002/tse2002.pdf
- Confidence only from checks: HIGH needs a check that confirmed it; UNKNOWN is never proof (causes).
- A fix ladder from inspect to advanced recovery; a failed verification goes back to diagnosis (ladder).
- A fix becomes a recipe only with necessity, a negative check and the goal still done, all measured (kernel/proof, Recipe).
- Agentless (sample several model fixes, let the tests decide) and a GBNF grammar for the reply form (model-repair, proposed).

## Found and fixed while rewriting

- The old read-only guard let "env rm", "command rm", "sed -i", "> file", ">> file" and background jobs through.
- Compiler positions ("foo.c:3:10:") were part of the message, so the same missing header in two files counted as two
  different failures.

## Build

    gradle test                      every station with code (settings.gradle finds them; build.gradle wires "after")
    python3 tools/check.py           every station complete, ORDER current
