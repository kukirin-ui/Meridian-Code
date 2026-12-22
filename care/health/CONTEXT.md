# Self-check

- Kind: service · state: built · after: care/pulse, kernel/health, kernel/json, bus/ports · web after: kernel/page

src/android: Crash (why the app stopped, the WebView renderer recovery), moved unchanged from the old shared Java.

## What the start-up check catches

On every start Core looks for: Termux and Termux:API (one-tap Set up Termux), Termux's permission (Allow, Android's own
prompt), Setup's packages and the embedding model (the Setup finding names what is missing), a port whose model file is
gone (portmodel:PORT; only the owner can pick another), a port that should answer and does not (world:PORT), the search
index (index:*, search), storage (Survival's storage state) and notifications (notify). Each has a repair that asks first,
or says where to tap.

## assurance.health and an engine that does not answer (web/meridian-health.js)

assurance.health says Core's record in plain words: what is late, off or failed, and the one thing to do about it. An ask
that used its whole time without an answer is kept in Core's data "engines.down" and is an entry in Health (SelfCheck
engineFindings) until the same ask answers again; Self-Test's engine checks write there too.
