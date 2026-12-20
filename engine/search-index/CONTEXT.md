# Search index

The vectors of every card, and the cosine search over them.

- Kind: store · state: built · after: - · web after: bus/ports, front/chat-kit, kernel/clock, kernel/page, phone/termux-jobs

## Where it is today

- knowledge/pack/vector-search-server.py (Index)


## What the code really does

- Index loads the card vectors, embeds a query through the embedding server and ranks by cosine.

## Inputs

cards and their vectors

## Outputs

top cards for a query

## Taken in (2026-12-08, with the owner's yes)

- search-index-endpoint (found): The search server in front of the index: cosine first, then the reranker orders the best 30. The function; the port itself is the search station under ports/.

## A changed embedding model (Core › Boot)

vector-search-server.py reads which model the embedding port runs (/v1/models, every 10 s) and compares it with the
index's header. Another model: /search answers 503 {"rebuilding": true, "index_model", "embedding_model"}, /health says
rebuilding and not ready, and build_vectors.py runs in the background for the new model (log: ~/.meridian/index-build.log;
a lock file lets only one build run, so Core's own rebuild after a change and this one never collide). The builder writes
to .building and replaces the index in one step; the server sees the new time stamp and loads it. Until then the apps
use the keyword search (meridian-knowledge falls back when the remote search fails). build_vectors.prompts holds each
model's prefixes: EmbeddingGemma "task: search result | query: " and "title: none | text: "; Qwen3 Embedding an
instruction on the question and nothing on the cards (so existing Qwen3 indexes stay valid).

## Seeing and fixing a build (Core › Boot › Search index)

One build at a time on purpose: two builders would write the same .building file, and the one embedding port answers
one batch at a time, so a second build gives no speed and doubles RAM and CPU. /health carries "build": running (the
lock is held), done / total (.progress.json) and, when a build stopped, "problem" and "fix", which the server reads
from the last lines of ~/.meridian/index-build.log with plain patterns (no model, no network): connection refused or
HTTP 5xx → start-embedding; Incomplete or done < total → resume; dimension changed → fresh; No space → space; no pack →
setup; another traceback → fresh. GET /buildlog gives the last 60 lines; POST /rebuild {"fresh": true|false} runs the
builder now. Core reaches all three through CorePorts.search / searchFix (Java HTTP on 127.0.0.1). The problem is a
finding of Core's repair desk (care/maintenance, SelfCheck: index:resume, index:start-embedding, index:fresh,
index:setup, index:space): Health lists it, every repair is a Trust Ledger record, and in read-write mode Core goes on
or starts the embedding port by itself (starting over only on a tap). Boot's Search index box shows the progress and
the log and its buttons go through the same repair (health.repair); it polls every 3 s while a build runs.
