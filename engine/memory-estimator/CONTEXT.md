# Memory estimator

Model metadata plus settings to the RAM a run needs: weights, chat memory (KV), compute buffers.

- Kind: converter · state: built · after: gguf-reader

src/main/java/meridian/engine/memory/:
- Memory.java: estimate(model, run) -> need, stream (what stays resident when a MoE model is mapped from storage), kv,
  rec (a hybrid model's recurrent state), spec (MTP head or draft model), exact (from the header or a rough guess).
  kvBytes(cache type), kvLayers, recurrentBytes.
- resident(model, run, gpuShare, cpuMoe): what must be in real RAM to start (anonymous memory Android counts), apart
  from weights mapped from the file. The wake check uses it (residency-manager).
- Context.java: fit(messages, ctx, reply length, overhead): the old fitToContext; tokens are 3.2 characters each.

What it takes, not what it looks up: the run's settings come in already checked (spec, mmap off, mlock on: the checks
move to settings-to-flags), and bytes per written token comes from the speed predictor (null: no streaming estimate).

golden/golden.js cuts fitEstimate, kvLayers, recurrentBytes, KVB, paramsOf, paramsFromMeta, BPW, bpwOf, ADV_FLAGS,
advOk, estTok, msgChars, fitToContext and realCtx out of chat.js, and bytesPerToken out of speed-predict.js, unchanged;
only meshTuneFor and draftFor are stand-ins that hand over what the case says.
