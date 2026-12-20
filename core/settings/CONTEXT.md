# Settings

The shared family settings model. Core stores the canonical record and publishes it on `prm.suite`; the apps consume that shared state.

- Kind: rule · state: built · after: kernel/json, library/mind, bus/ports
- Dependencies: `kernel/json`, `library/mind`, `bus/ports` (see `station.json`).

## Settings contract

- `Suite` owns the defaults, validation, serialization and internet-allowance rule.
- Helper switches are independent of Heat Guard and Safeguard.
- Heat Guard limits cover battery, CPU, GPU and AP temperatures. Safeguard's resume thresholds remain at least 2 °C below the corresponding Heat Guard limits.
- Network switches are `master`, `core` and `hard`. Loopback destinations are local and do not require internet access; external requests require the applicable family/Core switches.
- `FamilyPrefsShape` defines the separate small cross-app preference contract (theme, language, motion, haptics, notices, refresh and VPN-only state). It is not the same record as `prm.suite`.

## Android integration

`SettingsApi` stores and publishes the shared settings, accepts validated changes and records changes through the Core recorder. `FamilyPrefs` and `FamilyPrefsProvider` implement the small family preference provider contract.

Run `gradle :core:settings:test`.


The `net.hard` field records the observed CoreVpn service state. `SettingsApi.setHardOffline` is the internal publisher used by the VPN lifecycle callback; the public `mind.suite` route rejects direct `net.hard` writes so a preference cannot masquerade as an established tunnel.
