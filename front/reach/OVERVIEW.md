# Meridian Reach — the picture, milestone 1

Branch `app6-reach`, from `integration-audited` at `db2a4b2`. Everything new is under `front/reach/`. The working name is the constant `Name.TITLE` (`Reach`).

## Modules

- **Name** — the one title, package and version.
- **Schema / Store** — one SQLite file. Version 1. Grants, journal, outbox, cache.
- **Net** — the only door to the network. Offline switches, grants, Retry-After, a breaker per host.
- **AndroidHttp** — the only class that opens a connection.
- **Session** — Core here, Core away, and the document the page paints.
- **Asks** — the five asks. Four say they are not built. `state` is real.
- **BridgeGate** — refuses any page that is not Reach's own.
- **fake-core** — a debug provider on Core's authority. Not inside the Reach APK.

## The five asks

The caller is the app Android names. This arrives on `cmd.ask.reach`:

```json
{ "kind": "ask", "id": "a1",
  "body": "{\"run\":\"r1\",\"engine\":\"reach\",\"ask\":\"fetch\",\"seconds\":30,\"input\":{\"service\":\"github\",\"path\":\"/a\",\"query\":\"\"}}" }
```

| Ask | input | output when it exists |
|---|---|---|
| reach.fetch | service, path, query | items, at, stale |
| reach.put | service, path, contentRef, mode (`add`, `replace`, `both`) | id, url, version |
| reach.share | contentRef, how (`link` or `file`), until | url, until |
| reach.query | connection, sql, params, limit (1 to 500) | columns, rows, truncated |
| reach.state | nothing | online, accounts, queue, lastError |

A refused caller gets `state: "refused"`. An unbuilt ask gets `state: "failed"` and `why: "Not built yet."` Large bytes are a `content://` URI, never JSON.

## Database

`reach.db`. WAL, `synchronous=NORMAL`, `busy_timeout=5000`, foreign keys on, `user_version` 1.

account, secret, service, blob, item (with `content_hash`, so a pinned file can be kept), outbox, grant_rule, journal, setting, ask_pending.

The grant table is named `grant_rule` because `grant` is a SQL word. A missing row means ask. Cache default 1 GB. Eviction skips a blob that a pinned item names.

## OAuth, when that milestone starts

Not in this build.

- **Google.** An Android OAuth client for `com.meridian.reach` plus the SHA-1 of the key you sign with. No client secret. Sign-in is Credential Manager. Drive uses AuthorizationClient and the `drive.file` scope. Play services holds the grant. A Web client secret is never copied into the APK.
- **GitHub.** The code-for-token call still requires a client secret, even with PKCE, so that flow is refused. The path that fits is the device flow: client id only. New apps after 5 January 2027 issue eight-hour tokens.
- **Nextcloud.** No client to register. Login flow v2. The app password is stored only as ciphertext.
- **S3.** Not OAuth. The key is typed on the phone and stored as ciphertext.
- **Postgres, PostgREST, Supabase.** No service-role key in the APK.

## What changed in the plan, and why

- GitHub device flow is the exception, because the code flow cannot be public.
- Google refresh tokens are not stored. Play services holds that grant.
- The page does not use the family's assembler. That assembler allows connections the skeleton must not have.
- The phone uses the platform SQLite, not the AndroidX bundled driver. This schema does not need FTS5, and the bundled driver would pull Kotlin in. The SQL is the same one the tests run.
- StrictMode kills the process on a network call from the main thread. Disk death is log-only, because WebView reads its own files on that thread.
- `tools/check/check.py` will fail on this folder until the family allows the documents and regenerates `front/ORDER`. Those files were not edited.

## What was run

`sh front/reach/check`

- JVM: 59 passed, 0 failed.
- Page: 9 passed, 0 failed.
- The socket scan: 1 passed, 0 failed. Only `AndroidHttp` opens a connection.

`sh front/reach/script/build.sh`

- `meridian-reach-0.1.0-debug.apk`
- `meridian-fakecore-0.1.0-debug.apk`
- Both verify. Both are signed by the same throwaway certificate, SHA-256 `7a9a640528cfb0db8c8df2b44bacc417cf92df97f4d1657cd77a1f2d55001f67`.

## What was not run

- No install on a phone, so no Galaxy S26 cold start, no airplane-mode radio, and no real Core process being killed by Android.
- The instrumented smoke test does not exist yet. The JVM test stops fake-core in the middle of a write instead.
- `tools/check/check.py` was not made green, because that would mean editing files outside `front/reach/`.
