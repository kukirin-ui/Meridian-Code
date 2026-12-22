# Search

The library's search: BM25 per field and word group, the rarest-group rule, cover and trust, thresholds that fail closed, the app and helper boost, the helper a question belongs to.

- Kind: service · state: built · after: index, query, kernel/text · web after: bus/ports, front/chat-kit, kernel/page, learn-gate, mind, pack, phone/termux-jobs

## The code

From meridian-knowledge.js (search, boost, route, TRUST, APPS, HELPERS (lines 159-252, 289-294)), rewritten in Java. model-context's SameAsOldEngineTest holds every station of the search to the old engine's answers on the real pack: 1347 questions, the same cards, scores to 1e-9 and the same model text.

## The math

- per field: weight * idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len / avg)), idf = ln(1 + (N - df + 0.5) / (df + 0.5))
- score = sum of group bests * (0.45 + 0.55 * cover) * trust (proven 1.25, verified 1.15, inbox 1, method 0.8)
- kept: score >= 6, cover >= 0.34, score >= 0.45 * top; boost (app area 0.15, app word 0.25, app card 0.2, helper 0.3, at most 1.6) only orders

## knowledge.keep

The one way something learned is stored (keep in web/meridian-library.js; library/fixes KeepRule is the same rule in Core). A proven fix names its
test and what ran it. The versions of the cards a fix was made with go into its tools and into the list MeridianRouter.recheck
compares with, a learned card as a learned card. Test: test/keeptest.js.
