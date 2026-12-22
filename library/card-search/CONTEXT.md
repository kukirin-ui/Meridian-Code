# Card search

The fix library's search rules: query words (letters and digits, at most 12), the FTS MATCH text and the score that ranks hits, now in the Retrieval Engine (kernel/rust); and the pages' card edits (meridian-cards.js).

- Kind: rule · state: built · after: kernel/rust · web after: kernel/clock, kernel/page, learn-gate, mind, pack, phone/termux-jobs

## The code

Taken from Core's LibCards.java (lines 154-208), bodies unchanged, then ported to Rust: native/retrieval/src/card_search.rs,
reached through kernel/rust (RustCore.call "cardQuery" and "cardRank", used by library/fixes FixLibrary.search). The Java
at cd789494 writes the parity vectors (native/parity/gen.sh) that the Rust must match.

## The rules in numbers

- score = 10*hits/terms + sum(weight)/terms + 0.1*ln(1+count); weight 3 signature, 2 error text, 1.5 file, 1 code; a query word matches as a prefix
- no query: ln(1+count)
- order: score, then confirmations (count), then the newest; ties keep the FTS order

## Its own

meridian-cards.js
