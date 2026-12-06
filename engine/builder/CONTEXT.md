# Builder

Builds one llama.cpp from one preset, static, in its own CMake folder.

- Kind: script · state: found · after: none

## Where it is today

- apps/chat/web/tweaks-pro.js (all, cfg, problems, packages, cmakeArgs, script)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- script() writes the whole build as one Termux shell job: packages, git fetch of the chosen ref, CMake with the chosen switches, the three targets.
- problems() refuses combinations upstream refuses (e.g. KleidiAI with SVE, Vulkan without its headers).
- The switches themselves (all()) are the list shown in Tweaks › llama.cpp › Build.

## Inputs

a build preset (switches, ref)

## Outputs

llama-server, llama-cli, llama-bench in a build folder, and a build log
