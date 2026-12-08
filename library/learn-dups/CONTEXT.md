# Card look-alikes

Counts pairs of live cards that say the same thing in other words (75% of one's words in the other), skipping cards with the same fingerprint and pairs the owner marked as different; at most 200.

- Kind: converter · state: built · after: kernel/json

src/main/java/meridian/library/learndups/LearnDups.java. count(cards), words, cover, textFp, fpOf. The old
LearnDups, unchanged; golden/run.sh records its answers on random card sets.
