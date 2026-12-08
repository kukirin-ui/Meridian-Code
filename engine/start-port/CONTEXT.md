# Start a port

Starts one port's llama-server from that port's own preset (its build, model, flags, environment) and says how it went.

- Kind: script · state: built · built the new way (RULES.md at the top of the repo): everything for it is in this folder.

What is here:
- script/start.sh: the start itself. Reads the preset (never runs it), checks it, takes the port's own build
  (~/.meridian/ports/PORT/bin/llama-server, or Termux's for BUILD package), says UP when this preset's model already answers,
  stops whatever else is on the port, starts detached, waits for /health, and ends with one line (READY, UP, FAIL, SLOW,
  MISSING, BADPRESET, BADFLAG, NOBUILD) and its exit code.
- conf/presets/8080.env, 8081.env, 8082.env: one per port. Models from the phone (2026-12-08): 8080 MiniCPM5-15B-A2.5B
  (MoE, mapped, --cpu-moe), 8081 Qwen3.5-4B, 8082 Qwen3.5-0.8B (CPU build). CTX, THREADS, CORES, NGL are starting values
  until checked on the phone.
- src/: Preset.java, the same checks in Java, so Core refuses a preset before it reaches the phone.
- src/test: StartPortTest runs start.sh in sh against a stand-in llama-server (src/test/resources/fake-llama-server).

Decisions:
- No step-down ladder. The old start dropped refused flags one by one and fell back to the CPU; with one pinned build per
  port, a refused flag means the preset is wrong, so the start stops and says which flag (BADFLAG).
- No borrowing: a port without its own build does not start (NOBUILD).

Not here (their own stations): stopping a port, its health readings, building a port's llama.cpp, checking a preset's
flags against its build's --help before it is saved, sleeping when idle.
