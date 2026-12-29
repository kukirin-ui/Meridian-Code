# Port presets

Every port's preset (role, build, model, flags) in one format: kept, checked and changed here, the same way for every port.

- Kind: store · state: built · after: - · web after: bus/ports, front/chat-kit, hardware/cpu-clusters, kernel/page, kernel/text

What is here:
- The presets themselves live with their ports: ports/PORT/conf/preset.env (everything for a port in its folder).
  conf/model-cards.json: the sampling each model family's makers recommend, per request.
- The ports today, by role: main and helper (chat), the CPU build, the GPU build, the embedding model
  (search by meaning: Core's knowledge, the Fixer's retrieval, Android Lab's cases) and the reranker.
  Their numbers live in ports/PORT/conf/port.json. They are starting values until a port's
  start (READY) and a speed test on the phone prove them.
- script/check.sh: is a preset right? OK port role, or BADPRESET key. script/set.sh: changes one key of any port's preset,
  checked on a copy first.
- script/cores.sh: which cores a large mixture answers fastest with on this phone. script/compare.sh: every large model of the phone
  answers the same on one port, started by start-port with the port's own settings; the numbers stand in ports/PORT/compared and
  beside each model in Core › Models. Both change no preset.
- src/: Preset.java, the same checks for Core; PresetTest runs the script and the Java on the same 1,000 presets.

Any model in any role: MODEL is the owner's choice. The role decides its own flag (the start adds --embedding or
--reranking), llama.cpp takes the pooling the model's own file names, and a MoE is seen in the file itself. ARGS holds
only the owner's tuning. READY (start-port) proves the model does the role's job, whatever model it is.

## Taken in (2026-12-08, with the owner's yes)

- config-composer (built): Owner's basics plus a chosen configuration plus his changes: the one set of values a world starts with. Its code composed settings the old way; a port preset is the one set of values now.
- world-registry (proposed): The list of worlds: the declared ones and those the owner added, with role, preset and state. The list of ports is the ports/ folder, one folder per port.


## Driver action result contract

Per-port driver actions use \`termuxRun\`, whose \`ok\` only says the job completed; the shell exit code is appended to output as \`exit N\`. Report success only when the job is present and the exit code is zero. RADV updates use a temporary extraction directory and atomically replace the library only after the archive contains a valid \`vulkan.radeon.so\`; a newer downloaded archive must be detected.
