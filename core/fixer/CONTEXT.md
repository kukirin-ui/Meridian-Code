# Core's Fixer

Core answers every app's Fixer questions (`fixer.*` through the FamilyDataProvider extension `FixerApi`), so Parallel,
Chat and the Lab ask one engine instead of each running its own; a page that cannot reach Core keeps its own copy.

- Kind: service · state: built · after: fixer/templates, fixer/localize, fixer/sbfl, fixer/program, fixer/model-record, fixer/checks, fixer/error-facts, fixer/evidence, kernel/json, kernel/rust, kernel/facts
- `FixerEngine`: fixer.candidates (fixer/templates, plus up to 8 rewrites from learned rules first), fixer.localize,
  fixer.rankCards / topSimilar / mineTemplates (Rust: retrieval structural), fixer.rules (Rust: learning unify).
- `CoreModelRecord`: fixer.recordOutcome / calibration / importCalibration, `model-record.json` in Core's files.
- `FixerProbe`: the Board's facts (engine, rust, model-record, last-failure).

Moved here on 2026-12-19 from fixer/template-repair's Android source set: the Core glue needs the Board (care/pulse,
layer 2), and fixer/template-repair stays a layer-1 library that the pages' fixer stations use.

## Where the ideas come from

- Rules from fixes: anti-unification with a hole map and a regression guard over every proven line, the way Meta's
  Getafix learns fix patterns; learned rewrites are tried first and the Sandbox judges them (Google's agentic repair
  work, Passerine and its bug-reproduction tests, validates every candidate by running it).

## Open (closed)

- kernel/unify's Java copy was removed on 2026-12-19 with the owner's yes.
