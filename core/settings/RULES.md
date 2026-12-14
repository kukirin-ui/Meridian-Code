# Settings: rules

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails).
2. Keeps its own files only in its own folder.  
   Checked by: tools/check/check.py.

## Its own

1. Safeguard stays at least 2 °C under Heat Guard for every sensor, whatever is stored or set.  
   Checked by: SuiteTest (switchesAndLimits, storedFormRoundTrips).
2. A helper switch changes only that helper; the Translator is off until the owner turns it on.  
   Checked by: SuiteTest, SuiteTranslatorTest.
3. Loopback is never the internet; anything else needs master and Core's switch on.  
   Checked by: SuiteTest (internetRule).
