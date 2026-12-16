# Program

A program as the repair engine reads it, in 10 languages: files as lines, strings and comments masked, the names in a line, functions and the scope of a line, names close to a misspelt one.

- Kind: converter · state: built · after: kernel/jscompat

## From

apps/parallel/web/meridian-repair.js (FAM, KEYWORDS, mask, idsIn, progOf, fileOf, FN_HEAD, functions, endOf, scopeOf, findFn, dist, nearest, PRINT), rewritten in Java; the same answers, held by RepairSameAsOldTest (108 real generated cases in 9 languages, 81 repair loops).

## The numbers

- dist: Damerau-Levenshtein (optimal string alignment), a transposed pair costs 1
- nearest: within max(2, ceil(len/3)); a prefix of each other counts 1.5; nearest first, then shorter

## A JavaScript leftover kept

- The old keyword set was a plain object, so constructor, toString, valueOf ... counted as keywords; kept, or candidates would change.


## Masking details verified in the Java implementation

- Bash double-quoted text is retained as code, but its quote boundaries are tracked so a `#` inside the quotes is not mistaken for a shell comment.
- Masking preserves the input line length, including a trailing escape character, so line/column offsets remain stable.
- Direct regression coverage is in `src/test/java` (ProgramTest); the larger same-as-old repair suite still covers the surrounding repair behavior.
