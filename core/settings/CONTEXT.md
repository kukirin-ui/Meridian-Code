# Settings

The owner's family settings: one record for all five apps, published by Core on prm.suite.

- Kind: rule · state: built · after: kernel/json
- Suite.java: helpers (one switch per app's model-free helper, and Core's Translator, off until turned on), heat (Heat
  Guard: the owner's limits for battery, CPU, GPU and AP in °C; a model pauses at a limit), safe (Safeguard: the readings
  a paused model waits for; always at least 2 °C under Heat Guard), net (master for the whole family, core for Core's own
  requests, hard for Android's VPN that routes everything to nowhere). The limits are safety guards, not a helper:
  switching a helper off never switches them off.
- json(state) and read(stored): the stored and published form; anything missing or out of range keeps its default.
- netAllowed(state, url): loopback always; the internet only while master and Core's switch are on.

The defaults live here only; an app shows what Core publishes. From Clean-Meridian's Core: mind/Suite.java with
SuiteTest and SuiteTranslatorTest, and the parts of Mind.java that read, wrote and applied it.
- change(state, set, caller, what): an app's change, refused whole when any part is wrong; hard offline only from Core.
- src/android SettingsApi: kept in Core's preferences, published on prm.suite from Core's start (so every app reads the
  same values, defaults included), mind.suite {set} for any family app (the owner's tap), each change a ledger record.

