# Port 8087, LiteRT-LM: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Starts and stops only through its run script, and declares the RAM it needs and its limit before it starts.  
   Checked by: os/ budget check before start (not built yet).

## Its own

1. Its configuration (conf/port.json, conf/preset.env) matches the port topology.  
   Checked by: tools/gen/genports.py --check (tools/check/check.py)
2. Core starts it only through engine/residency-manager (it fits it in RAM first) and engine/start-port, from its own preset and its own build (bin/litert-server and the LiteRT-LM runtime in lib/python, installed by update/setup from conf/build.env).  
   Checked by: gradle :engine:start-port:test (StartPortTest.aLitertPortRunsALitertlmModelOnTheBackendThatLoadsIt, aLitertPortWithoutItsRuntimeOrWithNoBackendDoesNotStart)
3. Its preset is a chat model in a .litertlm file with only the backends to try in ARGS.  
   Checked by: gradle :engine:port-preset:test (PresetTest.theShippedPresetsAreValidOnePerPort, aLitertPresetIsAChatModelInALitertlmFileWithItsBackends)
4. Its model is pinned by size and SHA-256 (conf/model.json); a file that does not match is not used.  
   Checked by: node tools/check/test_stations.js ports/8087 (modeltest.js)
5. When it runs, it answers /health and says which backend loaded the model (/props backend).  
   Checked by: ports/8087/check alive (on the phone)
6. A picture, a wav or a tool call is accepted only when the loaded model can do it; an http address is refused and never fetched; a bad or oversized file is a 400 with the reason. Qwen3 0.6B, text only, is unchanged.  
   Checked by: gradle :engine:start-port:test (aLitertModelThatCanSeeTakesADataUrlAndRefusesAnHttpAddress, aLitertModelThatCanHearTakesWavAndRefusesAnythingElse, aLitertModelReturnsOneToolCall, aLitertModelReturnsTwoToolCalls, aLitertModelTakesAToolResultBack, aLitertModelStreamsTextAndAToolCall, aBrokenPictureIsRefused, aPictureOverTheLimitIsRefused, aModelWithoutVisionRefusesAPicture, aLitertModelStillAnswersPlainText, aLitertPortRunsALitertlmModelOnTheBackendThatLoadsIt)
