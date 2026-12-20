# Words

The library's words, English and Croatian: fold, stem, words, tokens without stop words.

- Kind: converter · state: built · after: kernel/jscompat

## The code

From meridian-knowledge.js (fold, stem, words, toks, STOP (lines 44-64)), rewritten in Java. model-context's SameAsOldEngineTest holds every station of the search to the old engine's answers on the real pack: 1347 questions, the same cards, scores to 1e-9 and the same model text.

## The math

- fold: lower case, NFD without combining marks, đ is d; a short hyphenated pair (wi-fi) is one word
- stem: -ings -ing -edly -ed -ies -es over 5 letters, -s over 4, -e over 5

## Where JavaScript and Java differ (closed here)

- \b, \w: ASCII in JavaScript (WB); \s and trim(): JavaScript's Unicode spaces (JS_SPACE, jsTrim)
- the old stop list was a plain object, so "constructor" counted as a stop word: kept
