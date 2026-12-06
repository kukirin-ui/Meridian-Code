# Settings to flags

The composed configuration to llama-server flags, for one world and one build.

- Kind: converter · state: found · after: config-composer

## Where it is today

- apps/chat/web/chat.js (sq, ADV_KEYS, SPEC_KEYS, ADV_FLAGS, maskCores, ADV_GONE, tuneMigrate, advOk, meshNgl, meshSplit, meshTs, smeMode, smeEnv, llamaEnv, familyOf, draftFor, draftFind, DRAFT_PMIN, draftFlags, specOpts, slotsOn, memOpts, loadMode, THINK_BUDGET, thinkFlags, meshOpts)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Each option is checked against a pattern and becomes exactly its flag(s) (ADV_FLAGS); anything else is dropped.
- Flags are grouped (SPEC, MEM, THINK, OPT) so a llama-server that refuses one drops only its group; the step-down logic lives in the start script.
- Old and new llama.cpp names are both produced (-lm vs --mlock/--no-mmap, --spec-draft-n-max vs --draft-max).
- llamaEnv() writes the environment (own build on PATH, Vulkan driver, ~/.meridian/env, SME2 threads) before the flags.

## Inputs

composed configuration, model metadata, port

## Outputs

flag groups and environment lines
