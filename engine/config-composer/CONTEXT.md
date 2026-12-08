# Config composer

Owner's basics plus a chosen configuration plus his changes: the one set of values a world runs with.

- Kind: converter · state: built · after: verified-configuration-base, gguf-reader, memory-estimator, settings-to-flags,
  kernel/jscompat, kernel/json (tests)

src/main/java/meridian/engine/composer/Composer.java:
- defaults(owner's raw defaults), forModel(model's tune, defaults, xclipse) -> tu; forPort(tu, tune, port, xclipse,
  cores) applies a seat's role preset (ROLE, role); tu is what settings-to-flags reads.
- Cards and sampling(): the makers' sampling per request (conf/model-cards.json, the old model-cards.js as data).
- RUN_KEYS, captureRun, applyRun, cleanRun: the run part of the Tweaks presets.
- fitCtx (Auto-tune's context step, with an estimate function from memory-estimator), benchNgl, coresMask.

Not here, on purpose: the presets' build, driver and environment parts (tweaks-pro.js cfg(), RUNENV, DRIVERS) belong to
the build stations (build-manager, world-ensure) and go there.

One difference: a saved setting stored as JSON null is read as not set (the old code passed null on; none was found).

golden/golden.js cuts every function it checks out of chat.js, ports-page.js, model-cards.js and autotune.js unchanged;
the run lines of tweaks-pro.js's capture, apply and clean are copied, and the harness stops if tweaks-pro.js no longer
has them word for word.
