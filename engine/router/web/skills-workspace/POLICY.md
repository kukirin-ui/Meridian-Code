# ICM policy

ICM is mandatory for every write, edit, add, improve, delete, skill card, agent output, and packaged zip. Jake Van Clief's Interpretable Context Methodology (2026) is the layout. The folder shape is the MDBOTS three trees in `THREE_TREES.md`.

## Layout

One skill folder:

- `CONTEXT.md` with the headings Inputs, Process, and Outputs
- `references/<ID>.md`, the one card
- `output/` for practice results and logged lessons

One tree, once:

- one routing file, `CONTEXT.md` at the tree root
- one `bibliography.md`

Trees:

- Code Master: `agents/1-code/` (L-01 to L-36)
- Graphics Master: `agents/2-graphics/` (G-01 to G-36)
- Understanding Master: `agents/3-understanding/` (U-01 to U-36)
- Revenue layer: `revenue/` (R-01 to R-16). This is the shared pipeline, not a fourth tree.

## Six fields together

Keep all six on the one card. Do not split them. Heading names follow the tree:

- Code: Why it exists; How it is made; What you can change; How it is learned; Proof of mastery; Sources
- Graphics: Why it matters; How it works; Ways to vary it; How it is learned; Signs of mastery; Sources
- Understanding: Why it exists; How it is made (both halves); What you can change; How it is learned; Bridge test; Sources
- Revenue: Why it matters; How it works; What you can change; How it is learned; Proof it works; Sources

## Facts

Do not invent a fact, a file, a path, or a source. Label the unknown. Sources are the numbered entries already in that tree's `bibliography.md`. Confirm a source before adding it. Unchecked output is a draft.

## Roster

One agent, Meridian: Qwen3.5-4B (`Qwen_Qwen3.5-4B-Q4_K_M.gguf`, vision through `mmproj-Qwen_Qwen3.5-4B-f16.gguf`) on the Galaxy S26, models in `/sdcard/modelsAndroid`. It is served by `llama-server` in Termux (Vulkan, Samsung Xclipse 960) at `http://127.0.0.1:8080/v1` and used by Meridian Chat. The Scout, Scribe, Mid, and Lead roles and the Honor 70 roster are retired; see `agent.md`. Thermal policy stays at the phone's factory limits; the guard values (pause and resume) live in `config/cluster_config.json`.

## Personas

Scout, Scribe, Mid, and Lead obey `agent.md`.

## Home folder

An agent may work in the Termux home folder and workspace, including outside `~/meridian-sandbox`. A new file is written immediately. Deleting or replacing an existing file outside the sandbox shows the change and waits for a fingerprint. install apk shows the file and waits for a fingerprint, then Shizuku installs it.

## Healer

If `CONTEXT.md` is missing, a skill sits in the wrong tree, `mesh.json` paths are broken, or a prompt is missing, the healer restores this layout and both mesh sets without asking. Agents may run it with `TOOL HEAL`.
