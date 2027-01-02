# Start a port

Starts one port's server from that port's own preset (its build, model, flags, environment) and says how it went: llama-server, or for a preset with BUILD='litert' the port's LiteRT-LM server.

- Kind: script · state: built · after: port-preset · web after: bus/ports, stop-port, front/chat-kit, hardware/task-killer, kernel/page, phone/elevation, phone/termux-jobs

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
- script/litert-server.py: a LiteRT-LM port's server (BUILD='litert'). The port's own launcher (bin/litert-server,
  written by update/setup with the runtime in lib/python) runs it. It loads the preset's .litertlm on the first backend
  of --backends that takes it (auto: NPU when the port's dispatch folder holds a dispatch library, then GPU, then CPU),
  and, when the file says it can see or hear, opens that same kind of backend for the picture and the wav (the CPU when
  the text backend is the NPU). It names itself litert-server, and answers /health, /props (n_ctx, backend), /v1/models,
  /v1/chat/completions (streamed or whole) and /tokenize. Text is the old shape. A model that can see takes OpenAI
  image_url data URLs; one that can hear takes input_audio wav; tools and tool_choice come back as OpenAI tool_calls
  and a tool message is sent back in (the client runs the tool; automatic_tool_calling stays off; a forced call is a 400,
  because the runtime cannot force one). An http address is
  refused. What this model cannot do, a broken file, or a file over 4 MiB is a 400 with the reason, before the model
  is asked. The router, the wake job, port health, idle sleep and Stop treat it as any chat port. The start adds
  --dispatch and --cache (the port's folders) and prints BACKEND before READY.
- A model server is a process named llama-server or litert-server: start, stop, health, idle-watch, the wake job and the
  game posture all look for both names.
- src/test: StartPortTest runs start.sh in sh against a stand-in llama-server (src/test/resources/fake-llama-server) and,
  for LiteRT-LM, the real litert-server.py over a stand-in litert_lm package (src/test/resources/fake-litert).
- src/main/java holds only package-info.java: the build takes a station as a project only when it has Java code, and
  StartPortTest had silently stopped running when Preset.java moved to engine/port-preset.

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
windows' semScript, ports-page ensure, live-gadget; see the duplicate list kept during the move, removed on 2026-12-14). This script is the one start; those
places are to call it. What the old meshScript did that this did not, taken over:
- the architecture check (3.0.33): ARCH_UNKNOWN when the port's build does not know the file's architecture;
- the adapters: LORA in the preset (absolute .gguf paths), loaded unapplied, every one at scale 0 after the start,
  LORA_ABSENT for one not on the phone, LORA_IDS with the server's list;
- the report lines before READY: BACKEND, MTP (the file's MTP head).
Not taken over, on purpose: dropping a refused flag and starting again without it (the old start tried up to five
fallbacks). A refused flag is BADFLAG: the preset says what runs, and a bench or a proven card always describes what
really ran. Chats on disk came back on 2026-12-22: the page saves the main port's slot before it loads another model
(slotKeep), --slot-save-path is in the preset, and start.sh makes the folder and keeps it to the owner's size. A draft
model (Tweaks > Drafting > Draft model) goes in ARGS (-md, --spec-type draft-simple) and the Fit counts it. Still to take
over: the old llamaEnv (per-port environment beyond the port's env file).
