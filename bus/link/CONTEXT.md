# Link

how the apps talk through Core: link.

- Kind: service · state: planned · after: -

    FamilyPrefsRules  (src/main) the family's shared settings from the old shell's smali: seven keys, newest copy wins,
                      unchanged writes skipped; tested
src/android (package com.meridian.shell / com.meridian.port, the old names, because the manifest and the other apps use
them): FamilyPrefs (provider and window.MeridianFamily), CoreLink (window.MeridianCoreLink), and moved unchanged from
the old shared Java: Port, Work, Data, Lease, CoreAsync, BrainLink, BrainProvider, CoreElevate.
