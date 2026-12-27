# AGENTS.md: Meridian Reach (sixth app of the Meridian family)

You are building one Android app. Read this file completely, then work in Plan mode first and wait for the owner's approval.
"Reach" is a working name; keep it in one constant so the owner can change it.

## 1. What it is

Meridian is five Android apps that work on one phone: Core (the coordinator), Chat, Parallel, Gaming and NullCloud. They run local
AI models and are private by default. Reach is the sixth: **the family's one door to the online world**. Accounts, cloud files,
remote databases, sharing, clipboard and sync live here and nowhere else, so the other five can stay offline.

**Where you work.** Repository https://github.com/kukirin-ui/Meridian-Code (GPL-3.0-or-later), on a new branch `app6-reach` made from
`integration-audited`. Everything you write goes under `front/reach/`; this file stands there as `front/reach/AGENTS.md`. The rest of the
repository is your reference: read it, reuse it by pointing at it, and do not change a line of it. Never commit to `integration-audited`, never
force-push, never merge, never open a release. One commit for each finished milestone, not many small ones. The Meridian side reviews the branch and
merges it.

**The three sentences that decide every doubt**
1. The owner sees what leaves the phone, where it goes, and can stop it.
2. Nothing waits for the network: every screen works from local data and says how old it is.
3. If something is not built or not connected, the screen says so. No sample data, no fake success, no dead buttons.

## 2. Stack (fixed)

- Java 17 for the Android side, thin: bridges, services, providers. Logic goes in plain Java modules with no Android import, so
  JVM tests run it. Rust (JNI) only for a measured hot path. No Kotlin, no smali.
- The screen is one `WebView` page: plain HTML, CSS and JavaScript, no framework, no CDN, no remote code. All assets are in the APK.
- `minSdk 26`, `targetSdk 35` (the same as the family today; read `tools/build/build-app.sh`).
- Package `com.meridian.reach`, label "Meridian Reach". App id in the family: `reach`.
- Third-party libraries: only when needed, pinned by version and checksum, licence compatible with GPL-3.0-or-later. Expected:
  AndroidX SQLite (bundled driver), AndroidX Browser (Auth Tab / Custom Tabs), AndroidX Credentials, WorkManager, OkHttp.
- No analytics, no crash upload, no advertising id, no Firebase requirement.

## 3. How it connects to Meridian (inputs and outputs)

Apps never talk to each other directly. Everything goes through Core's content provider and is checked there.

**Provider:** `content://com.meridian.core.data` (`FamilyDataProvider`), method `call(method, namespace, bundle)`; Core names the
caller by its package and signature. Read `bus/ports/src/android/java/com/meridian/core/data/FamilyDataProvider.java`,
`bus/ports/src/main/java/meridian/bus/ports/PortRules.java` and `bus/ports/web/meridian-bus.js`.

**Permissions** (all `protectionLevel="signature"`, declared and requested as the other apps do):
`com.meridian.permission.CORE`, `com.meridian.permission.FAMILY_PREFS`, `com.meridian.permission.FAMILY_RUN`.
They work only when the APK is signed with the family's key. **You never get that key and never ask for it.** Build a debug APK; the
owner signs.

**Core is required.** Reach is one part of a system, not an app of its own. Without Core it shows one screen: what is missing and one button
that gets it. There is no standalone mode and no second code path for it. For your own work build a small `fake-core` debug app, signed with
the same debug key, which answers on the same provider with the same rules; it is a test tool and never ships.

**Core can be away for a moment** (Android ended it, or it updates). Reach then goes on from its own database: it shows what it has, keeps new
work in the outbox, lets running transfers finish, opens no new connection for another app (nobody can check the owner's switches), and
hands everything over when Core answers again. Test this by stopping `fake-core` at each step.

**Ports** (JSON, declared in `bus/ports/conf/ports.json`; at most 64 KB unless the port says otherwise):

- In: `prm.suite` (owner's switches: `netMaster`, `netHard`, helpers, heat), `prm.theme` (one theme for all apps), `tlm.phone`
  (battery, heat, memory; never read the phone yourself), `cmd.reach` (requests to you), `cmd.ask.reach` (asks carried by Core).
- Out: `tlm.app.reach` (check-in: opened, topology, helper, active, missing parts), `evr.log` (what you did that another app may want
  to know: `{ what, level }`), `cmd.<app>` (a request to another app), `cmd.ask.core` (only `ask-answer`).
- Long work: ask Core to hold it, as the other apps do (`tlm.work.reach` is written by Core). Core's service is the one process
  that always runs, so work goes on when the owner opens another app.

**Asks Reach answers** (new; propose their exact JSON in the plan). Every one is refused while the owner's switch for that caller is off:

- `reach.fetch` `{ service, path, query }` -> `{ items, at, stale }`
- `reach.put` `{ service, path, contentRef, mode }` -> `{ id, url, version }`
- `reach.share` `{ contentRef, how, until }` -> `{ url, until }`
- `reach.query` `{ connection, sql, params, limit }` -> `{ columns, rows, truncated }`, read-only unless the owner allowed writes
- `reach.state` -> `{ online, accounts, queue, lastError }`

Large content never travels as JSON: pass a `content://` URI with a one-time read grant (`contentRef`).

**Changes needed outside `front/reach/`** are the family's own work. Do not make them; list them in `front/reach/INTEGRATION.md`: the app in
`ports.json` (`apps`, `asks`), `Ports.APPS`, `Roster`, `SelfCheck.FAMILY`, `core-apps.js`, the generators and the release script.

## 4. The offline promise

- `netHard` true or `netMaster` false: Reach makes no connection at all, also not for icons or time. It shows "Offline by your choice".
- A per-caller table decides which app may use which service: `never`, `ask each time`, `always`. Default `ask each time`.
- A question to the owner names the caller, the service, the exact data and its size. "Never" is as easy to tap as "Allow".
- An activity journal shows every connection: time, caller, host, bytes up and down, result. The owner can delete it.
- One HTTP client for the whole app. A test fails when another class opens a socket or a URL.

## 5. What to build, in this order

Each milestone is a working APK with its tests. Stop after each one and report.

**M1 Skeleton.** Page, theme, bridges, `fake-core`, the "Core is needed" screen, check-in, offline switch, journal, one HTTP client, database, Self-Test page.
Accept when: opens in under 1 s to a usable screen on a Galaxy S26, works in airplane mode, survives Core going away and coming back, no request leaves the phone unasked.

**M2 Sign-in.** OAuth 2.0 Authorization Code with PKCE `S256`, in the browser (Auth Tab, else Custom Tab), never in a WebView. `state` and `nonce`
checked. Redirect by a verified https App Link where the provider allows it, else a private scheme. No client secret in the APK:
a provider that needs one is not supported, and the screen says why. Sign in with Google through Credential Manager. Passkeys where offered.
Refresh tokens are encrypted with an Android Keystore key, excluded from backup, never logged, never given to the page or another app.
"Sign out" revokes at the provider and deletes locally. Several accounts for one service.
Accept when: process death during sign-in recovers; a stolen code without the verifier is useless (test); tokens never appear in logs (test).

**M3 Files.** One interface, several services: GitHub, Google Drive, WebDAV (Nextcloud), S3-compatible. List, search, open, upload, download,
move, delete to trash. Resumable transfers, checksums, conflict copies ("both kept"), a pinned "available offline" set.

**M4 Share and clipboard.** Android share sheet in and out. A share link through the owner's own service with an end date and "stop sharing".
Clipboard between the owner's devices through his own service, end-to-end encrypted, off by default. Text marked sensitive by Android is
never stored or synced.

**M5 Databases.** Connections to PostgreSQL (through PostgREST or Supabase), SQLite files, and any REST or GraphQL endpoint described by the
owner. Table browser, query page with history, export CSV and JSON. Read-only first; a write shows the exact statement and the number of
rows before it runs.

**M6 Sync.** Meridian's own data (cards, settings, chats the owner picks) to the owner's service, encrypted on the phone before upload.
Outbox pattern: the change and its outbox row are written in one transaction; a worker sends them in order, idempotently.

**M7 Automations.** "When X happens at a service, do Y": new file, new release, a row changed. Runs under Android's rules (WorkManager), says
when it last ran and why it did not.

## 6. Data

One SQLite database, WAL, one writer connection and a small pool of readers, `synchronous=NORMAL`, `busy_timeout=5000`, foreign keys on.
Schema version in `user_version`; every migration has a test from every earlier version. `PRAGMA quick_check` at most once a day while
charging. Suggested tables: `account`, `service`, `item` (remote id, etag, version, parent, size, modified, local state), `blob` (content hash,
path, refs), `outbox` (id, op, payload ref, attempts, next_at, last_error), `grant` (caller, service, rule), `journal`, `setting`.
Cache has a size limit the owner sets (default 1 GB), evicts least recently used, never the pinned set. Content is stored once by hash.

## 7. Speed and staying alive

- First usable frame under 1 s; a tap answers within 100 ms, at least with "working"; scrolling keeps the frame rate.
- Nothing on the main thread: no disk, no network, no JSON over 10 KB. StrictMode on in debug, with death on violation.
- Show local data at once, refresh behind it, change only what changed. Prefetch only on Wi-Fi and while the phone is cool.
- Anything over 1 s shows its way: which step, how much of how much, what came back, and Stop.
- Retries: exponential backoff with jitter, honour `Retry-After`, a circuit breaker per host, a deadline on every call.
- Android may kill the process at any time: every operation is resumable from the database. Test it by killing the process at each step.
- When the owner opens another Meridian app, close the page and free its memory within 4 s (read `front/shell/web/meridian-rest.js` and
  `Rest.java`); transfers go on in the service.
- On `onTrimMemory`, drop caches. On heat status `SEVERE`, pause what the owner did not ask for just now.

## 8. Look

The owner's words: light, simple, clear, fast, effective. Dark, one accent, one kind of travelling light. A list row is one line: a dot, a name, a
few words, one button; details open under it. No page needs endless scrolling at 70 % scale. Touch targets at least 48 dp. One plain
sentence instead of a label in brackets. Settings are found where they act. Every wait has a real progress. English only.
Study `front/core/web/core-fold.js`, `core-apps.js`, `core-uefi.css` and `front/steps/web/meridian-route.js`, and match them.

## 9. Code

One file, one job, under about 500 lines. A short header says what the file is for and its public functions. Comments give the reason, not the
action. No dead code, no TODO in a finished milestone, no commented-out blocks. Errors carry words a person can use. No reflection, no
`eval`, no dynamic code loading. Input from the network is untrusted: size limits, strict parsing, escaped before it reaches the page.
A JavaScript bridge has the smallest possible surface, validates every argument and refuses any page that is not the app's own.

## 10. Tests

JVM tests for all logic, page tests in Node, and an instrumented smoke test. A local fake server for every service: slow, cut in the middle,
wrong length, 401, 403, 409, 412, 429, 500, wrong certificate. Each test ends within 30 s. A change that repairs a fault brings the test that
would have found it. Report results as they are; a failing or skipped test is named in the report.

## 11. What you deliver

`README.md` (what works, what does not, how to build), `INTEGRATION.md` (section 3, the exact JSON of every port and ask, and the changes
needed outside `front/reach/`), `SECURITY.md` (what is stored, where, how encrypted, what can leave the phone), `PRIVACY.md`, source, tests, build
script that runs on Linux and in Termux, and a debug APK for each milestone.

## 12. Never

Never ask for or store a password, key or token of the owner in the repository, logs or tests. Never sign a release. Never send data to a server that the
owner did not choose. Never add a Meridian account or a Meridian server. Never answer an Android permission question for the owner. Never copy
code whose licence does not allow it; name the source of what you do reuse. Never claim something works that you did not run.

## 13. First reply

Do not write code yet. Answer with: (a) the module list with one sentence each, (b) the exact JSON of the five asks, (c) the database schema, (d) which
services need the owner to register an OAuth client and the exact steps, (e) the risks you see and what you would change in this file, and
(f) the plan for M1 as small steps with the test of each.
