# Reach privacy — milestone 1

Reach is the only Meridian app that is allowed to talk to a server the owner chose. In this milestone it has no server of its own, and it does not add a Meridian account.

- The other apps do not get a connection by default. The missing grant is "ask", and asking is not built yet, so the connection does not happen.
- The journal is on the phone. The owner can delete it. It records the host, not the path and not the query.
- Reach does not read the battery, the heat or the memory itself. Those come from Core's `tlm.phone` when Core is there.
- There is no analytics, no crash upload and no advertising identifier.
- fake-core is a test tool. It should not be installed on a phone that already has the real Core.
