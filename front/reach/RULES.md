# Reach: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.
   Checked by: `tools/check/check.py --check`, once Reach is allowed to be a station.
2. Keeps its own files only in its own folder.
   Checked by: review of the `app6-reach` diff.

## Its own

1. The working name is `Name.TITLE`.
   Checked by: `front/reach/test/pagetest.js`.
2. One class opens a connection. Every other call goes through `Net`.
   Checked by: `front/reach/test/scantest.js`.
3. `net.master` off, `net.hard` on, or this app's own switch off, and the client does not connect.
   Checked by: `meridian.reach.NetTest` inside `front/reach/check`.
4. A grant defaults to ask. Never and always stick. The journal stores the host, not the query.
   Checked by: `meridian.reach.GrantTest`.
5. With Core away, new work stays in the outbox and is handed over once when Core answers.
   Checked by: `meridian.reach.CoreTest`.
6. `fetch`, `put`, `share` and `query` say they are not built. `state` is the real row. A caller named inside the JSON is ignored.
   Checked by: `meridian.reach.AskTest`.
7. The bridge refuses a page that is not Reach's own.
   Checked by: `meridian.reach.BridgeTest`.
8. The database is versioned, a pinned blob is not evicted, and quick_check runs at most once a day while charging.
   Checked by: `meridian.reach.SchemaTest`.
9. While Core is starting, the screen says so and looks again after 1, 2, 4 and 8 seconds. Away, with Look again, comes only after the fifth look. Not installed is said only when the package manager says so. Leaving stops the looking. One look runs at a time.
   Checked by: `meridian.reach.StartsTest`.
