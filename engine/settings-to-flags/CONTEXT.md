# Settings to flags

The composed configuration to llama-server flags, for one world and one build.

- Kind: converter · state: built · after: kernel/jscompat, kernel/json (tests). config-composer comes after it: it uses the settings vocabulary (ADV_KEYS, advOk, tuneMigrate)

src/main/java/meridian/engine/flags/:
- Flags.java: opts(tu, m) the options line; advOk and the advanced options' forms; loadMode (-lm and the old
  --mlock/--no-mmap); memOpts (--cache-ram, saved chats, --cpu-moe); thinkFlags; ngl/split/ts (where the model runs,
  in words too); llamaEnv/smeEnv (build, driver, switches, SME2); maskCores/tuneMigrate (settings before 3.0.37); sq.
- Spec.java: speculative decoding (opts: SPEC, SPECMIN, SPECOLD lines), draftFor/draftFind/draftFlags, baseKey
  (the model's base whatever its quant: adapters are matched by it too), familyOf, path (a model file's full path).

tu and m are maps, as the old code kept them: values the owner typed may be text or numbers, and are read as JavaScript
read them (meridian.kernel.jscompat.Js). The model list, last scan and models folder come in as Spec.Known.

One change: a negative CPU mask ("-1") made the old loop run forever; it is no mask now.

golden/golden.js cuts the functions out of chat.js and ports-page.js unchanged; stand-ins only for the GPU's name, the
core count and the port's environment, which the case gives.
