# Career Library

A portable, evidence-backed profession and competency catalog found through the one shared library.

- Kind: script · state: built · after: -
- Public content is portable Markdown/JSON; Meridian is an optional host.
- This station checks profession packages (sources, order of the competencies) and exports them. `tools/gen/career.py` writes every competency into the shared library (`library/pack`, area `career`), so every app finds them with the same search as all other cards. Claims with a dated source are `verified`, all others `inbox`.
- It does not own a database, search index, model router, source fetcher, trust ledger, or assessment authority.

## Package contract

A package contains a profession identity, version, competencies, and source records. Competencies have stable IDs, learning outcomes, prerequisites, evidence requirements, and a claim status. All references must resolve before publication.

## In Meridian

`knowledge.find` brings competencies like any other card; a caller that wants them surely says `career: 3` (Coder, Media, Fixer, Laboratory).
After a change of `data/professions/index.json`: `python3 tools/gen/career.py`. `tools/check/check.py` says when it was forgotten.
