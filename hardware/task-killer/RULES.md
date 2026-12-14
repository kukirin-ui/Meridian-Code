# Task killer: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. When it dies it is restarted by its rule; past its limit it stays stopped and the stop is recorded.  
   Checked by: os/supervisor (built; wired at the end).

## Its own

1. Never stops what must keep running: Termux, Core, the home screen, keyboards, accessibility, dialer, SMS, live wallpaper, device admins, system UI and the protected list, or a system app that was never updated  
   Checked by: KillerTest.targetsKeepWhatMustNeverStop
2. Looks at no more than 80 apps  
   Checked by: KillerTest.atMostEightyAreLookedAt
3. Says honestly what it did: from Android 14 on nothing is stopped by Android's call, and the answer says asked 0  
   Checked by: KillerTest.fromAndroid14OnNothingIsStoppedAndTheAnswerSaysSo
4. Lists the most recently used first, then by name  
   Checked by: KillerTest.theListIsMostRecentFirstThenByName
