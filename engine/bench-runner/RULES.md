# Bench runner: rules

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

1. A candidate runs only when its preset is right and the Fit says FIT; only chat ports so far  
   Checked by: BenchTest.aCandidateRunsOnlyWhenTheFitSaysFit
2. It measures exactly what the port runs (start-port's start.sh), with llama-server's own timings and the real RAM, and stops the server it started  
   Checked by: BenchTest.oneMeasurementOnThePhoneBecomesAnObservedCardInMind (sh, the real start.sh, a stand-in server)
3. The result goes to Core's Mind as a BuildCard; a run that failed is kept with why  
   Checked by: BenchTest.oneMeasurementOnThePhoneBecomesAnObservedCardInMind, aRunThatFailsIsSaidAndKeptAsSuch
4. Model Lab's Index and Speed results each have Share score card: the run's own record becomes a picture (media/score-card)
   shared through Android's share sheet.  
   Checked by: node tools/check/test_stations.js media/score-card (scorecardtest.js)
5. Auto-tweak lowers a model's KV cache to q8_0 only when the Fit says it is tight in free RAM at f16 (the fitCtx check, 85% of MemAvailable), never with flash attention off and never over the owner's own KV cache type  
   Checked by: node tools/check/test_stations.js engine/bench-runner (kvtighttest.js)
