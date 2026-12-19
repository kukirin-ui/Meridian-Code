# Core's Fixer: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Gives every app the same candidates as the page's own engine (fixer.candidates runs fixer/templates, held equal to the page by its same-as-old tests); rules learned from proven fixes only come first, and a change already known to fail is never offered.  
   Checked by: gradle :fixer:templates:test, :fixer:template-repair:test; cargo test -p learning unify, -p meridian_jni unify_ops.
2. A learned rule rewrites a line only through its hole map, and only when no proven line of its language contradicts it.  
   Checked by: cargo test -p learning (a_contradicted_rule_is_refused, languages_and_unmapped_holes_stay_apart).
3. Keeps one model record for every app, judged only by the Sandbox; a page's earlier rows are taken once and known rows are never overwritten.  
   Checked by: node fixer/flow/test/modelintelligencetest.js.
4. Reports on the Board what is there (engine, Rust core, model record, last failure); its look starts nothing.  
   Checked by: tools/check/probes.py; source review.
