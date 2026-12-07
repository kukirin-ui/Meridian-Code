# Structural retrieval

Which proven fix looks most like this failure, model-free: code shape, TF-IDF cosine and BM25 over the cards; proven fixes of the same shape mined into templates.

- Kind: service · state: built · after: kernel/text, kernel/jscompat

## From

apps/parallel/web/meridian-struct.js (abstract, toks, corpusStats, scorePair, similarity, mineTemplates, rankCards, topSimilar); rewritten in Java; the same answers, held by StructSameAsOldTest.

## The math

- score = 0.35 * same shape + 0.30 * TF-IDF cosine + 0.35 * bm/(bm+2), 6 places; counts above 0.05
- TF-IDF: tf/len * ln(1 + (N - df + 0.5)/(df + 0.5)); BM25 is kernel/text's
- template: 2 or more proven fixes with the same wrong=>fixed shape; confidence min(0.95, 0.55 + 0.08 * n)
