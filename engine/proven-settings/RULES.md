## Its own

1. Keeps no database of record and never shows a configuration that did not run here (OBSERVED or better only)  
   Checked by: ProvenTest.theBestAreTheFastestThatRanFromMind
2. Each port keeps its own: its preset, its cards (build-PORT-), and changes applied to it alone, only when the owner applies them  
   Checked by: ProvenTest.theBestAreTheFastestThatRanFromMind (another port has no cards; apply() gives that port's changes only)
3. Turbo's cores come from a run on this phone's GPU with this very model: the serving path before llama-bench, never another phone's card  
   Checked by: ProvenTest.theFastestGpuCardOfAModelIsWhatTurboStartsFrom
