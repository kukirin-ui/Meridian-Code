# Port presets: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. Every port has one preset in one format: ROLE, PORT, BUILD, MODEL, CTX, THREADS, CORES, NGL, ARGS, WAIT; chat on the main seats, the CPU build and the GPU build, embedding on the embedding port, rerank on the reranker. The search index is not a llama server and has no preset.  
   Checked by: PresetTest.theShippedPresetsAreValidOnePerPort
2. A preset is read, never run; a value outside its form is refused  
   Checked by: PresetTest.theScriptAndTheJavaAgree
3. Any model the owner picks works in any role: a preset names no model-specific flag; the role's own flag (--embedding, --reranking) comes from ROLE and is never set in ARGS  
   Checked by: PresetTest.anyModelForAnyRole, theScriptAndTheJavaAgree
4. Core (Preset.java) and the phone (check.sh) judge a preset the same way  
   Checked by: PresetTest.theScriptAndTheJavaAgree (1,000 changed presets)
5. Every port is changed the same way, one key at a time; a change that would break the preset leaves it as it was  
   Checked by: PresetTest.setChangesOneKeyAndRefusesWhatWouldBreakThePreset

- A preset with BUILD litert (LiteRT-LM) is a chat model in a .litertlm file, without adapters or speculative decoding, and its ARGS hold only --backends (auto, or npu, gpu, cpu in an order); check.sh and Preset.java agree.  
  Checked by: PresetTest.aLitertPresetIsAChatModelInALitertlmFileWithItsBackends

- change.sh changes a port's preset by its port number (MODEL, CTX, THREADS, CORES, NGL, ARGS; never ROLE, PORT or BUILD) through set.sh and check.sh, keeps every version, and takes each change back (--undo step by step, --shipped to Meridian's own preset, itself undoable); a model that is not on the phone or a preset that would be wrong changes nothing. A llama.cpp port's MODEL is a .gguf, a LiteRT-LM port's a .litertlm (check.sh and Preset.java).  
  Checked by: node tools/check/test_stations.js engine/port-preset (changetest.js), PresetTest


## Driver lifecycle

Do not treat an empty Termux output or a completed-but-nonzero job as success. Parse the final \`exit N\`, preserve the old RADV library until the new archive has been validated, and reject unknown driver values rather than silently selecting System.
