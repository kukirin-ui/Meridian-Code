# Survival Mode: rules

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

1. Core's state (ONLINE, DEGRADED, STORAGE_CRITICAL, RECOVERY) comes only from what it can check, with the reason.  
   Checked by: gradle :kernel:health:test (HealthTest survivalStates)
2. In STORAGE_CRITICAL only small writes pass; in RECOVERY no write passes.  
   Checked by: gradle :kernel:health:test (HealthTest survivalStates)
3. Each change of state is sealed in the Trust Ledger.  
   Checked by: gradle :core:ledger:test (LedgerTest)
4. Core's page shows the state and its details.  
   Checked by: gradle :update:setup:test (InventoryTest corePageRendersEverySectionInTheScheme)
