# World starter

Starts one world with its build, driver, environment and flags, and says how it went.

- Kind: script · state: found · after: world-registry, model-catalog, world-ensure, settings-to-flags, adapter-manager

## Where it is today

- apps/chat/web/chat.js (MAIN_PORT, killMain, killPort, meshScript, roleScript, meshLoadNow, roleStart, roleStop)
- apps/chat/web/port-windows.js (extraStart, load, stop)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- meshScript() is the start script: stop what holds the port, environment, flags, start llama-server, wait for /health, read back NCTX, BACKEND, SPEC, MTP, LORA_IDS.
- When llama-server refuses a flag it names it; the script drops only that flag (or steps its group down) and tries again.
- Since 3.0.37 every start ends by launching the idle watcher (residency).
- Three callers start worlds today: meshLoadNow (8080), roleStart (8081/8082) and extraStart (ports the owner added).

## Inputs

a world, its composed configuration

## Outputs

a running llama-server, or FAIL with the server's own error line
