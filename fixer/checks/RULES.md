# Checks: rules

What this station must always and never do, and what checks each rule.

## For every station

1. Uses only the stations named in `after` in station.json.  
   Checked by: Java: Gradle dependencies (the build fails). JS, shell, Python: tools/check/check.py (import scan, not written yet).
2. Keeps its own files only in its own folder: conf/, data/, log/ here; on the phone only under ~/.meridian/<place>/<area>-<id>.  
   Checked by: tools/check/check.py here (only the allowed names in a station folder); os/folder-guard on the phone (built; wired at the end).
3. The old code it replaces stays in Clean-Meridian until this station is built and its same-as-old tests pass.  
   Checked by: this station's tests.
4. Changes only through a decision record.  
   Checked by: review (no tool).

## Its own

1. Reads pass; writes, hidden programs, and allowed programs with writing or running options are refused; what the shell expands is judged.  
   Checked by: gradle :fixer:checks:test (ReadOnlyGuardTest readsPass, writesAndHiddenProgramsAreRefused, allowedProgramsWithWritingOrRunningOptionsAreRefused, whatTheShellExpandsIsJudged)
2. Toolchains only with a version-only option; readelf as the static ELF reader.  
   Checked by: gradle :fixer:checks:test (ReadOnlyGuardTest aToolchainsVersionOnlyAndAStaticElfReader, readingFormsOfTheHardenedToolsStayAllowed)
3. An allowlisted command must not be able to launch another program through a subcommand; ip is restricted to read-only address, route, link, neighbor and rule queries; awk rejects whitespace variants of system() and source-loading directives; sort rejects external compressors and explicit temporary directories.  
   Checked by: gradle :fixer:checks:test (ReadOnlyGuardTest allowedProgramsWithWritingOrRunningOptionsAreRefused, readingFormsOfTheHardenedToolsStayAllowed).
4. A check must be read-only; Parallel's doctor asks this guard (no copy) and its own read steps run as checks.  
   Checked by: gradle :fixer:checks:test (ReadOnlyGuardTest aCheckMustBeReadOnly, parallelsDoctorAsksThisGuardAndHasNoCopy, theDoctorsOwnReadStepsRunAsChecks)
