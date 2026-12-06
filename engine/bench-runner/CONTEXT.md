# Bench runner

Short measurements of one world: speed tests, the thread sweep, drafting on and off, Auto-tweak's grid.

- Kind: script · state: found · after: world-starter

## Where it is today

- apps/chat/web/chat.js (benchScript, benchParse, benchFmt, benchCfg, benchRun, benchLast, benchLine, specParse, specVerdict, specTest, sweepThreads, sweepParse, sweepRun, fitTest)
- apps/chat/web/autotune.js (args, smeLine, script, parseOne, score, groups, ubs, placements, grid, more, job, runAll)
- apps/chat/web/port-windows.js (askScript, propsScript)

The pieces are copied, untouched, into found/ (tools/harvest.py).

## What the code really does

- Three bench paths exist: Chat's speed test (llama-bench), Auto-tweak's grid (llama-bench jsonl per candidate) and the port window's quick ask.
- All are pinned to the model's cores; the owner's rule for phone benches is cores 6-9 and -ngl 40.

## Inputs

a world, a candidate configuration

## Outputs

pp and tg tokens per second, errors
