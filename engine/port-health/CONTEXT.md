# Port health

What each port is doing now, read from the port itself.

- Kind: service · state: built · after: router, kernel/json
- script/health.sh PORT...: one raw line per port: the process holding it, GET /health, GET /slots (busy or not),
  n_ctx from /props, RssAnon and RssFile, the model file.
- PortHealth.java: read(output) judges each line with engine/router's Router.health (the one rule for UP, BUSY, LOADING,
  DOWN; it is not written again in sh); foreign(): a server answers but no llama-server of ours holds the port.

From the old Chat: localEngineStatus (Chat's bridge), the port windows' state poll (port-windows.js pollScript) and
MeridianPorts.statusScript.
