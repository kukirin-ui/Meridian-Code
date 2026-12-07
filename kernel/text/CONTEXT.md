# Text

Text to numbers: tokens, PATH abstraction (strings, paths, hex, numbers become slots), BM25, TF-IDF cosine, SimHash near-duplicates.

- Kind: converter · state: built · after: none

## The code

Taken from Core's Kernel.java (Text (lines 177-266)), bodies unchanged; only the nesting is gone. Core's KernelTest cases are its test.

## The math

- BM25: sum idf * f*(k1+1) / (f + k1*(1 - b + b*dl/avgdl)), idf = ln(1 + (N - n + 0.5)/(n + 0.5)), k1 1.2, b 0.75
- TF-IDF cosine with idf = ln(1 + (N+1)/(df+1)); SimHash 64 bit over FNV-1a, near duplicate at Hamming <= 3
