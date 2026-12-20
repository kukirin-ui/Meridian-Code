# Mind

Core's knowledge, the one store of the suite: records (doc, card, skill, ctx) searched by their words with their trust,
and every learner's outcomes. No app keeps a second database of record.

- Kind: service · state: built · after: kernel/trust, kernel/text, kernel/bandit, kernel/json, kernel/db, kernel/rust · web after: bus/ports, kernel/page
- Offers: mind.put, mind.query, mind.outcome, mind.stats (Mind.java); the build-result contract (BuildCard.java).

src/main/java/meridian/library/mind/:
- Db.java: the SQLite it runs on (FTS5). On the phone androidx's bundled SQLite (the old Core's), in the tests Python's.
- Mind.java: the old Core Mind's store (apps/core/.../mind/Mind.java, about 94 KB, of which this is the knowledge part):
  doc, text_fts, outcome, arm, retired. put: a writer claims SOURCE at most; a record under its writer's own id changes
  in place (an app's id; Core's when it has that form); the same words are one record, near words (SimHash 3 bits) too;
  a document is kept in passages of 1,200 characters; retire moves a record out whole. query: BM25 (title 3x) x trust x
  use. outcome: the learner's Beta belief (forgets at 0.98) and, for a card, its use and trust.
- BuildCard.java: what bench-runner measured, as a card and its outcome. Its id is the configuration (port, model file
  and size, llama.cpp build, device, every setting): the same configuration measured again updates the same card, a
  changed one is another. Trust: put as SOURCE; one successful bench on the phone (scope "measured") makes it OBSERVED,
  never VERIFIED; VERIFIED comes from real use (an outcome with evidence from the port at work); a run that failed is
  UNVERIFIED (kernel/trust's verify-fail).

Not here, each in its own station: the fix library's cards (library/card), episodes (library/episodes), the trust ledger
(core/ledger), the mirror (library/mirror), the proof engine (kernel/proof), suite state and the internet switch (core).
Their calls from the old Mind.handle (mind.episode, mind.trust, mind.proof, mind.verify, mind.suite, mind.reason) are
answered there; the bus (bus/ports) carries them all.

src/android (compiled with Core's app; androidx.sqlite's bundled SQLite, station.json "android"):
- AndroidDb: meridian-mind.db on the bundled SQLite (it has FTS5), one connection and one lock for every store in it.
- MindApi: every "mind." method behind the family's data provider. The Mind answers put, query, outcome, stats; each
  other part registers its own (core/ledger mind.trust, library/episodes mind.episode(s), core/constitution mind.proof
  and mind.verify, ...). A change of knowledge or trust is a Trust Ledger record (Recorder, registered by core/ledger)
  and tells the mirror (onChange). env(): this phone, Android and Core (kernel/trust Env). gate(): Survival Mode.


## Four databases (2026-12-13)

Core's knowledge was one file under one lock: every app's search waited for any write and for the mirror's rebuild. Now
`Split` names four databases by owner, in lock order: learning (episodes, learned cards), fixes (the fix library),
knowledge (the Mind) and ledger (Trust Ledger, proofs). `AndroidDb.get(ctx, name)` opens each through `kernel/db` `Pool`:
one writer and half-the-CPUs readers, 3 to 6 (`Pool.readerCount`; `PRAGMA query_only=1`), WAL, `busy_timeout` 5 s, `synchronous` NORMAL (the ledger FULL:
it is the record of everything). Reads run on readers, never waiting for a write; `MindApi.add(method, db, fn)` marks
the methods that read and then change, which hold that database's writer. A write may reach down the order (an episode's
outcome teaches the Mind, which records in the ledger), never up: the pool refuses it at once. The first start splits the
old `meridian-mind.db` (Split.copy: schema, rows with rowids, indexes, a count per table, `quick_check`) and keeps it as
`meridian-mind.db.pre-split`; if anything fails, Core stays on the old file with one pool, and Core's Survival page says
so with the waits (`databases`, `knowledgeWaits`). A page's search or draw (`MeridianData.mind` query, rank) waits at
most 1.5 s; writes are never cut short.


## Survival write gate

MindApi gates only methods registered as writes. Database-writing methods are registered with their owning Split database; non-database mutations use `addWrite`. Read-only calls (query, stats, card lists, trust reads and Reasoner solve) remain available during RECOVERY and STORAGE_CRITICAL. The Reasoner learn operation is conditionally gated inside its handler; it must not cause solve requests to be blocked.
