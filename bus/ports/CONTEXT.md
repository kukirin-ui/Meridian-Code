# Ports

How the apps talk through Core: typed data ports, declared once.

- Kind: service · state: built · after: kernel/json
- conf/ports.json: every data port (tlm live reading, prm setting, cmd request to one app, evr event log) and the apps.
  The only place a port is declared.
- tools/genports.py writes src/main/java/meridian/bus/ports/Ports.java (Core's copy) and the TOPOLOGY block in
  web/meridian-bus.js (the apps' copy), with the model servers (ports/PORT/conf/port.json) and the router's jobs
  (engine/router/conf/jobs.json) added for the apps; tools/check.py fails when either is out of date. Both carry the
  topology's fingerprint (topo), which an app sends in its check-in so Core can tell an app built against another one.
- PortRules.java: what Core checks before every write: the port is declared, the calling app may write it (owner for
  tlm/prm, any family app for cmd and evr, only the owner clears its cmd port), the value is JSON within maxBytes and
  matches the schema; keyed ports one entry per key. JSON is kernel/json's.
- web/meridian-bus.js: the page side (publish, subscribe, read, send, inbox, take, log) with the same checks before it asks.
- web/meridian-ask.js: MeridianAsk.job(job, body): ask a model through Core by job name and wait for its words on
  tlm.work.<app>. The one wait loop for new page code (the Coder uses it; the Fixer, Chat and the media stage still have
  their own copies).
- src/android: FamilyDataProvider, the provider in Core that stores the ports (content://com.meridian.core.data).

From Clean-Meridian: docs/ports.json (its "models" now come from the ports' and the router's own files, its "organism"
from tools/registry.py), tools/genports.py, Core's PortRules.java (its own JSON reader replaced by kernel/json) and
PortRulesTest.java, FamilyDataProvider.java.
