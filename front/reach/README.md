# Meridian Reach — milestone 1

Reach is the Meridian app that talks to the network, so the other five can stay offline. This milestone is the skeleton. Sign-in, files, share, databases, sync and automations are not built, and the screen says so.

## What works

- One page, dark, one accent, one travelling light. It says "working" while a tap is in progress.
- Without Core installed: one screen and one button, Get Meridian Core.
- With Core away: the last saved copy, how old it is, and an outbox. A stopped Core does not lose the row. It is handed over once when Core answers.
- The owner's network switches. `net.master` off, `net.hard` on, or Reach's own switch off: no connection, and the words are "Offline by your choice".
- Grants. Missing means ask. Never and always stick. Another app does not get a connection until the rule is always.
- One journal. Host, bytes, result. The query string is not stored. The owner can delete it.
- One HTTP client, `AndroidHttp`. A test fails if any other Reach class opens a connection.
- One SQLite database, version 1. A pinned blob is not evicted. `quick_check` runs at most once a day, and only while charging.
- `reach.state` returns the real row. `fetch`, `put`, `share` and `query` answer "Not built yet."
- fake-core, a debug provider on `content://com.meridian.core.data`. It does not ship inside the Reach APK.

## What does not

- No account, no token, no file list, no share, no SQL, no sync, no automation.
- Reach is not in the family's port list yet, so a real Core will refuse the check-in until INTEGRATION.md is done. The error is kept. It is not hidden.
- Not run on a phone. Not timed on a Galaxy S26. Airplane mode was not flipped on a radio. The offline gate was tested by the switches, not by the radio.

## How to build

From the repository root, with Java 17:

```sh
sh front/reach/check
```

That runs the JVM tests and the page tests. It downloads `sqlite-jdbc` 3.47.2.0 (Apache-2.0) and checks the hash in `conf/deps.json`. The phone does not use that jar.

The debug APKs need `ANDROID_JAR`, `D8`, `AAPT2` and `APKSIGNER` (Android 35). On Termux, the family kit's `env.sh` is read when `PREFIX` is set.

```sh
sh front/reach/run
```

Output: `out/reach/meridian-reach-0.1.0-debug.apk` and `out/reach/meridian-fakecore-0.1.0-debug.apk`, signed with a throwaway debug key created there. That key is not the family key. Do not commit it. Install fake-core only on a test phone, and never over a real Core you care about: it uses the package `com.meridian.core`.

The APKs built for this milestone are also in `front/reach/build/`. They carry the throwaway signature, so a later rebuild will not install over them unless you keep that keystore.
