# Evidence

A failure to a snapshot: what ran, what it printed, how it ended, facts about the phone; secrets removed, what is missing listed.

- Kind: converter · state: built · after: core/secrets

## The code

src/main/java/meridian/fixer/evidence, tested in src/test/java (CI: gradle test).

- Snapshot (immutable, builder), Redactor (known shapes of keys and tokens, secret-named assignments, named facts, and working paths), ErrorReader (the earliest real error; Python at its exception line, Node at its XxxError line; signals from 128+n or the shell's words).

## Where it was before

- apps/parallel/web/meridian-diag.js (SECRET_NAME, SECRET_PAT, redact, ERR_LINE, readError, SIGNALS, signalOf, newId, snapshot, EVIDENCE)

## Notes

- The old code kept the phone facts as loose fields; here they are one map of named facts, each redacted when added.
- Secret-named assignments are redacted even when embedded in command arguments (for example, `env SESSION_ID=...`); fact values are redacted from their field names, and the working path is redacted too.
