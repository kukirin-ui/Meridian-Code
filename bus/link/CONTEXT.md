# Link

how the apps talk through Core: link.

- Kind: service · state: built · after: see station.json

    FamilyPrefsRules  (src/main) the family's shared settings from the old shell's smali: seven keys, newest copy wins,
                      unchanged writes skipped; tested
src/android (package com.meridian.shell / com.meridian.port, the old names, because the manifest and the other apps use
them): FamilyPrefs (provider and window.MeridianFamily), CoreLink (window.MeridianCoreLink), and moved unchanged from
the old shared Java: Port, Work, Data, Lease, CoreAsync, BrainLink, BrainProvider, CoreElevate.


## CoreAsync bounded bridge

`CoreAsync` is the one family-app client for Core's privileged Elevation Binder. Its normal, live-read and state-refresh work uses the shared `BoundedCalls` lane factory with finite queues; a full queue returns a retryable busy response. Operation JSON, argument count/length, callback IDs and native confirmation content are bounded before dispatch/display. The native confirmation token remains one-shot and is released if the WebView cannot post the dialog or its Activity is already destroyed. No app creates a second privileged runner.
