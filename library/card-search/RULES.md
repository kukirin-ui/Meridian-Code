# Card search: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. Queries carry no search syntax; a signature hit outranks a code hit.  
   Checked by: cargo test --locked in native/ (retrieval card_search tests and tests/parity.rs); gradle :kernel:rust:test (RustCoreTest theFixLibrarysWordsCarryNoSearchSyntax)
2. An edit needs a few words and a web link. The old answer is kept as Was. A link alone is not PROVEN; the owner's test is. Hide takes the card out and unhide puts it back. The same correction twice is one edit. A page that says it is verified, and one that does not is not. A title word finds the card when the engine is away.  
   Checked by: node tools/check/test_stations.js library/card-search (cardstest.js)
