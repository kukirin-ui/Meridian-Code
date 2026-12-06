# Verified configuration base

Settings that ran on a phone with measured speed and RAM; web values stay candidates until they run here once.

- Kind: store · state: found · after: none

## Where it is today

- apps/chat/web/soc-presets.js
- apps/chat/web/autotune.js (parseDetect, clusters, mask, haystack, match, bigCpu, capOf, val, resolve)
- apps/chat/web/tweaks-pro.js (BUILTIN)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- soc-presets.js holds per-SoC starting points with a source per value (src/rule/sweep); nothing is applied untested.
- autotune.js resolve()/match() pick the entry for this phone from getprop and the GPU name.
- tweaks-pro.js BUILTIN holds the owner's measured S26 set and five named presets: a second, separate base.
- Today the measured results themselves (Auto-tweak's winner, the thread sweep) are written straight into the model's settings, not into this base.

## Inputs

phone identity (SoC, GPU), job kind

## Outputs

candidate configurations with their source and measured numbers

## Open question

One base for soc-presets and the built-in presets, with measured results stored as entries?
