# Ports

How the apps talk through Core: typed data ports, declared once.

- Kind: service · state: built · after: kernel/json, kernel/db · web after: kernel/clock, kernel/page
- conf/ports.json: every data port (tlm live reading, prm setting, cmd request to one app, evr event log) and the apps.
  The only place a port is declared.
- tools/gen/genports.py writes src/main/java/meridian/bus/ports/Ports.java (Core's copy) and the TOPOLOGY block in
  web/meridian-bus.js (the apps' copy), with the model servers (ports/PORT/conf/port.json) and the router's jobs
  (engine/router/conf/jobs.json) added for the apps; tools/check/check.py fails when either is out of date. Both carry the
  topology's fingerprint (topo), which an app sends in its check-in so Core can tell an app built against another one.
- PortRules.java: what Core checks before every write: the port is declared, the calling app may write it (owner for
  tlm/prm, any family app for cmd and evr, only the owner clears its cmd port), the value is JSON within maxBytes and
  matches the schema; keyed ports one entry per key. JSON is kernel/json's.
- web/meridian-bus.js: the page side (publish, subscribe, read, send, inbox, take, log) with the same checks before it asks.
- src/android: FamilyDataProvider, the provider in Core that stores the ports (content://com.meridian.core.data).

From Clean-Meridian: docs/ports.json (its "models" now come from the ports' and the router's own files, its "organism"
from tools/gen/registry.py), tools/gen/genports.py, Core's PortRules.java (its own JSON reader replaced by kernel/json) and
PortRulesTest.java, FamilyDataProvider.java.

## Core's job records

meridian-bus.js only describes and reads the keyed port tlm.work.<app> (one entry per job id). Starting a job and
waiting on it is MeridianJobs' (phone/termux-jobs).

## Chat role resolution

The generated `MeridianBus.models()` includes both named server seats and router job routes. Chat resolves main/helper by server name and its judge/formatter by the router's `format` seat. The `judge` router job is a different workflow role (Fixer/Forge review), even though it currently shares the same CPU server.

## An engine's ask from another app

conf/ports.json "asks" lists which asks of the engines (kernel/page ASKS) may leave an app, and which app has the engine; a new
one is a line there and `python3 tools/gen/genports.py`. The path: MeridianEngines.ask, MeridianReach (web/meridian-bus.js, the asking half), Core's
work service (kind ask) or Core's page (ask.run), AskDesk (the rules, plain Java) with AskLine (the ports cmd.ask.APP), and MeridianReach's other
half in the app that has the engine. What Core answers by itself is in front/core CoreAsks. Secrets are set aside in the page
that asks and put back there. Tests: AskDeskTest (Core's rules) and test/reachtest.js (two real pages).
