# Start a port

Starts one port's llama-server from that port's own preset (its build, model, flags, environment) and says how it went.

- Kind: script · state: built · built the new way (RULES.md at the top of the repo): everything for it is in this folder.

What is here:
- script/start.sh: the start itself. Reads the preset (never runs it), checks it, takes the port's own build
  (~/.meridian/ports/PORT/bin/llama-server for every build type; package mode is copied there privately), says UP when this preset's model already answers,
  stops whatever else is on the port, starts detached, waits for /health, and ends with one line (READY, UP, FAIL, SLOW,
  MISSING, BADPRESET, BADFLAG, NOBUILD) and its exit code.
- The presets and their check are engine/port-preset's (it is installed next to this one: $MERIDIAN_ENGINE).
- READY means the port does its job: a chat port answers /health; an embedding port returns a vector from
  /v1/embeddings; a rerank port scores "Paris is the capital of France." above "Bananas are yellow." for the capital
  of France (at least 0.5). A server that runs but cannot do its job is stopped: BADMODEL.
- UP only when exactly this preset (model and every setting) already runs on the port; otherwise it starts again.
- src/test: StartPortTest runs start.sh in sh against a stand-in llama-server (src/test/resources/fake-llama-server).

Decisions:
- No step-down ladder. The old start dropped refused flags one by one and fell back to the CPU; with one pinned build per
  port, a refused flag means the preset is wrong, so the start stops and says which flag (BADFLAG).
- No borrowing: a port without its own private binary does not start (NOBUILD). Even package mode is copied into that port's folder; PATH is never a fallback.

Not here (their own stations): stopping a port, its health readings, building a port's llama.cpp, checking a preset's
flags against its build's --help before it is saved, sleeping when idle.

## Taken in (2026-12-08, with the owner's yes)

- settings-to-flags (built): The composed configuration to llama-server flags, for one world and one build. Its code and tests copied the old flag ladder; start-port does the job from a preset.
- world-starter (built): Starts one world with its build, driver, environment and flags, and says how it went. Its code built the old start script; start-port/script/start.sh is the start now.

## The one start (2026-12-08)

The old Chat started llama-server from seven places (meshScript, roleScript, startDetached, the residency watcher, the port
windows' semScript, ports-page ensure, live-gadget; see atlas/DUPLICATES-chat.txt). This script is the one start; those
places are to call it. What the old meshScript did that this did not, taken over:
- the architecture check (3.0.33): ARCH_UNKNOWN when the port's build does not know the file's architecture;
- the adapters: LORA in the preset (absolute .gguf paths), loaded unapplied, every one at scale 0 after the start,
  LORA_ABSENT for one not on the phone, LORA_IDS with the server's list;
- the report lines before READY: BACKEND, MTP (the file's MTP head).
Not taken over, on purpose: dropping a refused flag and starting again without it (the old start tried up to five
fallbacks). A refused flag is BADFLAG: the preset says what runs, and a bench or a proven card always describes what
really ran. Still to take over: saving the main port's KV slot before it is replaced (slotSaveBeforeKill), speculative
decoding (draft model, MTP, n-gram) and the old llamaEnv (per-port environment beyond the port's env file).
