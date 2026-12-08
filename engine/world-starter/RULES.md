# World starter: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Running it twice is safe: the second run changes nothing the first did not.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. The start script is the old Chat meshScript, character for character  
   Checked by: StartTest.sameAsOld (meshScript and all it calls cut from chat.js unchanged, run in node; 1,500 models, settings and seats)
2. Run for real: a model starts and says what runs (READY, BACKEND, SPEC, MTP, VKINFO, NCTX); a missing file and an unknown architecture stop it first  
   Checked by: StartShellTest (sh against a stand-in llama-server)
3. Each refused thing steps down alone, with a NOTE: speculative, a thinking flag, -lm, the cache options, one named flag (the others stay), the adapters, the GPU on Auto  
   Checked by: StartShellTest.eachRefusedThingStepsDownAlone, adaptersGoBeforeTheModelIsGivenUp, flashAttentionAndAutoGpu
4. A server that dies ends in FAIL with the log's end, at once, not after 170 s  
   Checked by: StartShellTest.aServerThatDiesEndsInFail
5. Loading the main port keeps the owner's other ports running  
   Checked by: StartShellTest.loadingTheMainPortKeepsTheOwnersOtherPorts
