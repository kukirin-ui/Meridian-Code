# Start a port: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Running it twice is safe: the second run changes nothing the first did not.  
   Checked by: not checked yet (a run-twice test per station).

## Its own

1. A port starts only from its own preset, checked by engine/port-preset, and its own build; another port's or Termux's build is never taken (NOBUILD)  
   Checked by: StartPortTest.aPortNeverUsesAnotherBuild, aPresetWithoutWhatItsRoleNeedsNeverStarts
2. READY means the port does its job: chat answers /health, embedding returns a vector, rerank orders a test pair right; a server that cannot is stopped (BADMODEL)  
   Checked by: StartPortTest.anEmbeddingPortIsReadyOnlyWhenItGivesAVector, aRerankPortIsReadyOnlyWhenItOrdersATestPairRight
3. A flag the build refuses is a wrong preset (BADFLAG): one start, nothing dropped, no second try  
   Checked by: StartPortTest.aRefusedFlagIsAWrongPresetNotSomethingToDrop
4. UP only when exactly this preset runs on the port; another model, or the same with other settings, is stopped and started again; no other port is touched  
   Checked by: StartPortTest.theSameModelAlreadyAnsweringIsUpAnotherIsReplaced
5. Every way out has its own last line and exit code  
   Checked by: StartPortTest.aPortStartsFromItsPreset, howItEndsWhenItCannotStart
10. Any model works: the role adds its own flag, and a MoE on the GPU (its *_exps tensors in the file) is mapped with its experts on the CPU unless the owner placed them himself  
   Checked by: StartPortTest.aMoeIsSeenInItsFileAndMapped, aRolesFlagIsTheRolesNotThePresets, anEmbeddingPortIsReadyOnlyWhenItGivesAVector
11. A LiteRT-LM port (BUILD litert) starts from its own launcher and runtime (NOBUILD without them), loads its .litertlm on the first backend that takes it (the NPU only with a dispatch library), says which (BACKEND), answers like a chat port, is UP when the same preset already runs and starts again when it changes; when no backend loads, FAILED with each backend's reason in the log. Text stays as it was. A picture, a wav and tools are accepted only when that file can do them, an http address is never fetched, and a request it cannot serve is a 400 with the reason.  
   Checked by: StartPortTest.aLitertPortRunsALitertlmModelOnTheBackendThatLoadsIt, aLitertPortWithoutItsRuntimeOrWithNoBackendDoesNotStart, aLitertModelStillAnswersPlainText, aLitertModelThatCanSeeTakesADataUrlAndRefusesAnHttpAddress, aLitertModelThatCanHearTakesWavAndRefusesAnythingElse, aLitertModelReturnsOneToolCall, aLitertModelReturnsTwoToolCalls, aLitertModelTakesAToolResultBack, aLitertModelStreamsTextAndAToolCall, aBrokenPictureIsRefused, aPictureOverTheLimitIsRefused, aModelWithoutVisionRefusesAPicture
12. Connected, Core starts every port (its Fit first); standalone, Chat starts only its own 8080 itself, with the same
  start.sh and preset through its own Termux link, and says that no memory check ran; any other port says it needs Core.  
  Checked by: node tools/check/test_pages.js (Start: without Meridian Core Chat starts its own 8080 itself)
14. A chat port never runs with llama-server's own 8192 MiB prompt cache: 2048 MiB, a MoE 256, unless ARGS names a size  
   Checked by: StartPortTest.thePromptCacheHasAPhoneSizeUnlessTheOwnerSetsIt
15. start.sh PRESET same only says whether exactly this preset runs (UP or OTHER); it stops and starts nothing  
   Checked by: StartPortTest.sameOnlyAsksAndChangesNothing
13. A server this script starts is the child of meridian-hold for that port. Stop writes stop.req; the parent signals the child, and it has not waited, so the pid cannot have been reused. A server with no holder is still stopped by its command line, and the check-to-signal window remains.
   Checked by: killtest.js (owned command line changes, no PATH kill; residual with no holder, TERM still delivered; a real stand-in is stopped only through the parent)
