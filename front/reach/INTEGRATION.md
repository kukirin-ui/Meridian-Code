# What the family still has to change

Nothing outside `front/reach/` was edited. Reach cannot be a full family member until these are.

## Ports

In `bus/ports/conf/ports.json`, add the app and the five asks, then regenerate. Do not hand-edit `Ports.java`.

```json
"apps": { "reach": "com.meridian.reach" }
```

```json
"asks": {
  "reach.fetch": "reach",
  "reach.put": "reach",
  "reach.share": "reach",
  "reach.query": "reach",
  "reach.state": "reach"
}
```

`cmd.ask.reach` and `cmd.reach` appear on their own once `reach` is an app, because those ports are `{app}` templates. Add `reach` to `prm.suite` `helpers` as a boolean. The check-in Reach sends today has `"topo":""` on purpose. After regeneration, the build should stamp the real fingerprint into `Name.TOPO`. Until then Core's roster will call Reach stale, and that is correct.

An ask arrives as Core already carries them:

```json
{ "kind": "ask", "id": "…", "body": "{\"run\":\"r1\",\"engine\":\"reach\",\"ask\":\"fetch\",\"seconds\":30,\"input\":{\"service\":\"github\",\"path\":\"/a\",\"query\":\"\"}}" }
```

The answer goes to `cmd.ask.core` as `kind: "ask-answer"`, same id. The body is `{run, state, verdict, output, evidence, used, why}`. The caller is the package Android names. A `caller` field in the JSON is ignored.

| Ask | input | output |
|---|---|---|
| `reach.fetch` | `{service, path, query}` | `{items, at, stale}` |
| `reach.put` | `{service, path, contentRef, mode}` `mode` is `add`, `replace` or `both` | `{id, url, version}` |
| `reach.share` | `{contentRef, how, until}` `how` is `link` or `file` | `{url, until}` |
| `reach.query` | `{connection, sql, params, limit}` | `{columns, rows, truncated}` |
| `reach.state` | `{}` | `{online, accounts, queue, lastError}` |

`contentRef` is a `content://` URI with a one-time read grant. Bytes do not ride in the JSON. Body limit here is 48 KB, under Core's ask cap.

While M3–M5 are absent, fetch, put, share and query return `state: "failed"` and `why: "Not built yet."` A caller switched off, or a service set to never, returns `state: "refused"` instead.

## Lists that still name five apps

- `bus/ports` `Ports.APPS` (generated)
- `care/health` `Roster` (it reads Ports, so the generated list is the one)
- `care/health` `SelfCheck.FAMILY`
- `front/shell/web/mshell.js` `APPS`
- `phone/net-switch` `CoreVpn` (it follows `Ports.APPS`)
- `peer/online` `PhoneTools.FAMILY`
- `front/ORDER` and `front/CONTEXT.md` (generated when `tools/check/check.py` sees `station.json`)
- `tools/check/check.py` `ALLOWED`, which does not yet permit `AGENTS.md`, `README.md`, `INTEGRATION.md`, `SECURITY.md`, `PRIVACY.md`, `OVERVIEW.md` or `package.json` in a station folder
- `evr.outcome` learner enum, if Reach is ever a learner. It is not one in this milestone.

`tools/build/build-app.sh reach` was not used. It would pull every station named in `after` and inject the family's page assembler, including scripts that are not Reach's. Reach's own script builds only Reach, plus the family's JSON reader, which it points at and does not copy.
