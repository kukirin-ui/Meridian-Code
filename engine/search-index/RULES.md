# Search index: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. The search port comes from the bus's table; the search is used only when its health says ready, and switching it off removes the hook  
   Checked by: node tools/check/test_stations.js engine/search-index (embeddingflowtest.js)
2. The index follows the embedding model: each index names the model that built it; while the embedding port runs another model a search answers 503 rebuilding (never one model's question against another model's cards), a rebuild for the new model starts by itself (one build at a time), and the finished index is loaded without a restart. Questions and cards are written the way the index's model wants (build_vectors.prompts: EmbeddingGemma's task/title prefixes, Qwen3 Embedding's instruction).  
   Checked by: node tools/check/test_stations.js engine/search-index (reindextest.js)
3. A build is seen and fixed from Core without the network: /health's build says running (the builder's lock), done / total (its progress file) and, when it stopped, the problem and fix read from the log's last lines (start-embedding, resume, fresh, space, setup); /buildlog gives the last lines; POST /rebuild goes on or starts over ({"fresh": true}). A failed build is retried after 30 s, never while one runs. The fix runs only through Core's repair desk (finding index:FIX), never a second repair path.  
   Checked by: node tools/check/test_stations.js engine/search-index (reindextest.js); node tools/check/test_stations.js front/core (uefitest.js, Boot › Search index); gradle :care:health:test (SelfCheckTest, the index finding)
