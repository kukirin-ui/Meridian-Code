# Trust Ledger

Every trust decision as one sealed record chained to the one before it: never edited, never deleted, a correction is a new
record; the whole chain, or only what is new, can be checked.

- Kind: store · state: built · after: -

## The code

src/main/java/meridian/core/ledger, tested in src/test/java (CI: gradle test).

    start()                                           once when Core starts: the marker, if the chain has none
    append(event, actor, subject, decision, reason)   shortened to 64 / 32 / 200 / 64 / 400 first, then sealed
    check(record, prev)                               SEALED, SHORTENED (by the old code after its seal: link right, words
                                                      not checkable) or BROKEN
    verify()                                          the whole chain; the incremental check starts from its result
    verifyNew()                                       only what was written since; once broken, false until a whole check
    recent(n)                                         the newest 1 to 100

Rows is the port to where the records live: Memory for tests; on the phone SQLite with SCHEMA (the old table, unchanged).
The clock and the record ids are given.

## The seal

SHA-256, lower-case hex, of [1, id, at, event, actor, subject, decision, reason, prev] written exactly as Android's org.json
writes it: every "/" escaped, the quote, the backslash and the control characters too. The old JVM tests used the JVM's
org.json, which writes "/" unescaped; the records that matter were written on phones, so this is Android's form, and the
chains already on phones still check.

## Changed from the old code

- A weakness closed: the old check took any record with a field at its limit (subject 200, reason 400 ...) whose seal did
  not match for one the old code had shortened after sealing, so such a record could be changed without the chain
  noticing. start() now writes a marker once (event ledger.sealed-since); before it, a shortened record is still told
  apart (the chains on phones keep checking); after it, every record was sealed after shortening, so a mismatch is a change.
  The marker is per phone, because each phone moved to the fixed code on its own day.
- verify() also sets where the incremental check starts (the old code needed a second call, resetVerified, every time).

## Where it was before

- apps/core/android/core/src/main/java/com/meridian/core/mind/Mind.java (coreRecord, ledger, recordOk, shortened, canonical,
  verify, trust, verifyNew, resetVerified, chainHead, chainOk, sha256, clip); LedgerSealTest ported unchanged but for the names.

- DbRows.java: the records in Core's Mind database (table trust, as the old Core had it); tested on a real SQLite.
- src/android LedgerApi: the ledger on the Mind's database, started with Core; it records every knowledge and trust change
  the Mind reports (MindApi.recorder) and answers mind.trust {ok, verify, recent}.

