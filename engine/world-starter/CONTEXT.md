# World starter

Starts one world with its build, driver, environment and flags, and says how it went.

- Kind: script · state: built · after: world-registry, model-catalog, world-ensure, settings-to-flags, adapter-manager,
  residency-manager, config-composer, kernel/jscompat, kernel/json (tests)

src/main/java/meridian/engine/starter/Start.java:
- script(m, tu, ask): the start script of one port (the old meshScript). ask: port, log, what to stop first, the extra
  ports to keep, the main port's slot-save line, the adapter files, the known models (draft), the port's environment.
- killMain(keep) and killPort(port, sig).
A seat's start (the old roleScript) is script() with that seat's port and log and killPort(port).

Not here yet: running it (the old meshLoadNow, roleStart, roleStop and port-windows.js extraStart/load/stop call Termux
and paint the page); that is wiring, done at the end with phone/termux-jobs (detached start, start.out read live).

Tests: StartTest checks the text against the old code; StartShellTest runs it in sh with a stand-in llama-server
(src/test/resources/fake-llama-server: refuses flags, dies, loses the GPU, fails adapters, as files in $HOME/fake say).
