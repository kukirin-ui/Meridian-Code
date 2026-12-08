## Its own

1. The model is recognized first (family, size, quantisation, MoE)  
   Checked by: ProvenTest.theModelIsRecognizedFirst
2. A tune starts from what is known: Mind's card for this model on this phone, else conf/baselines.json, else the port's own preset; the start says which  
   Checked by: ProvenTest.theStartIsWhatIsKnownMindFirstThenTheTableThenThePort
3. Around the start only a small ring is measured: at most 7, none twice, no GPU layers on a CPU build  
   Checked by: ProvenTest.theRingIsSmallAroundTheStart
4. Keeps no database of record and never shows a configuration that did not run here (OBSERVED or better only)  
   Checked by: ProvenTest.theBestAreTheFastestThatRanFromMind
5. Each port keeps its own: its preset, its cards (build-PORT-), and changes applied to it alone, only when the owner applies them  
   Checked by: ProvenTest.theBestAreTheFastestThatRanFromMind (another port has no cards; apply() gives that port's changes only)
