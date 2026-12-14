# Platform: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: tools/coverage.py and this station's tests.
4. Every read and write of its data goes through this station; nobody else opens its files or tables.  
   Checked by: not checked yet.

## Its own

1. The profile comes from the app's read and, when paired, the shell's; a shell section replaces the app's, and every row says where its value came from.  
   Checked by: gradle :hardware:platform:test (PlatformTest theShellFillsTheRestAndKeepsNoIdentifierOfThisPhone, theAppAloneSaysWhatOnlyTheShellCanRead)
2. Nothing is guessed: an unknown value stays empty; a row only the shell reads says need: shell at app level.  
   Checked by: gradle :hardware:platform:test (PlatformTest nothingUnknownIsGuessed, theAppAloneSaysWhatOnlyTheShellCanRead)
3. No identifier of this one phone is kept (serial number, IMEI, MAC, Android id), and only the listed system properties.  
   Checked by: gradle :hardware:platform:test (PlatformTest theShellFillsTheRestAndKeepsNoIdentifierOfThisPhone)
4. It is rebuilt only when the build fingerprint, the security patch, the read level or the format changes.  
   Checked by: gradle :hardware:platform:test (PlatformTest theKeyChangesWithTheFirmwareThePatchAndTheReadLevel)
5. The shell's read only prints.  
   Checked by: gradle :hardware:platform:test (PlatformTest theShellCommandOnlyReads)
6. A page reads the profile through MeridianPlatform: empty without Core, never an older profile over a newer one.  
   Checked by: node tools/check/test_stations.js hardware/platform (platformpagetest.js)
7. Every row says when it was read, how far it is proven (verified: Meridian measured it; observed: the phone said so; inferred: worked out), and, where it follows, what Meridian may conclude and what is not supported or not proven. No made-up confidence numbers.  
   Checked by: gradle :hardware:platform:test (PlatformTest everyRowSaysHowFarItIsProvenAndWhatFollows)

