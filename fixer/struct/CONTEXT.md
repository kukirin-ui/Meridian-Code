# Structural retrieval

Which proven fix looks most like this failure, model-free: code shape, TF-IDF cosine and BM25 over the cards; proven fixes of the same shape mined into templates.

- Kind: service · state: built · after: kernel/text, kernel/jscompat

## From

apps/parallel/web/meridian-struct.js (abstract, toks, corpusStats, scorePair, similarity, mineTemplates, rankCards, topSimilar); rewritten in Java; the same answers, held by StructSameAsOldTest.

## The math

- score = 0.35 * same shape + 0.30 * TF-IDF cosine + 0.35 * bm/(bm+2), 6 places; counts above 0.05
- TF-IDF: tf/len * ln(1 + (N - df + 0.5)/(df + 0.5)); BM25 is kernel/text's
- template: 2 or more proven fixes with the same wrong=>fixed shape; confidence min(0.95, 0.55 + 0.08 * n)

## Now in Rust (19 Dec 2026)

The Java port (Struct.java) never ran on the phone: no app carried it. It now runs in Meridian's Rust core,
`native/retrieval/src/structural.rs`, with the same answers to the last bit: its test reads this station's golden file
(`src/test/resources/golden-struct.json`, 257 questions over 452 cards, from the page's meridian-struct.js) and passes.
Core answers every app through it (`fixer.rankCards`, `fixer.topSimilar`, `fixer.mineTemplates`, fixer/template-repair
FixerEngine -> RustCore). The page's own copy runs only when Core cannot be reached. Struct.java and its Java test are
gone; commit 5f7672ea has them as the reference.
