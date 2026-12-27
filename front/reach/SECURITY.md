# Reach security — milestone 1

## What is stored

One database, `reach.db`, in the app's private directory. Backup is off.

| Table | What | Secret? |
|---|---|---|
| account | none yet | no tokens, no passwords |
| secret | reserved for a later milestone | ciphertext only, when it exists |
| service | eight names, all marked not ready | no |
| item, blob | only what a test or a later milestone writes | content by hash |
| outbox | the operation and its text | no tokens in M1 |
| grant_rule | caller, service, never / ask / always | no |
| journal | time, caller, host, byte counts, result | host only, never a query string |
| setting | this app's network switch, cache limit, last error, the last Core documents | the suite JSON Core already published |
| ask_pending | empty in this milestone | no |

The debug APK is debuggable and signed with a throwaway key that is not in the repository. It is not a release.

## What can leave the phone

Nothing, unless all of these are true:

1. Reach's own switch is on.
2. `prm.suite` `net.master` is not false.
3. `prm.suite` `net.hard` is not true.
4. The caller is Reach itself (the person at the screen) or that caller's grant for that service is `always`.
5. The host's circuit breaker is closed.

`AndroidHttp` is the only class that opens a connection. It does not follow a redirect. The page's policy is `connect-src 'none'`. The page has no address of a server in it.

A check-in is offered to Core on the phone. It is not a network call. If Core refuses it, the reason is stored and shown.

## What this milestone does not protect yet

There is no account and no token, so there is nothing to wrap with the Android Keystore yet. The `secret` table is there so a later milestone does not invent a second place. Clipboard encryption and the sync cipher are not built. The plan is AES-256-GCM, key in the Keystore, and the family's SPAKE2 for a second device.
