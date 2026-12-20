# Self-check

- Kind: service · state: built · after: care/pulse, kernel/health, kernel/json, bus/ports

src/android: Crash (why the app stopped, the WebView renderer recovery), moved unchanged from the old shared Java.

## What the start-up check catches

On every start Core looks for: Termux and Termux:API (one-tap Set up Termux), Termux's permission (Allow, Android's own
prompt), Setup's packages and the embedding model (the Setup finding names what is missing), a port whose model file is
gone (portmodel:PORT; only the owner can pick another), a port that should answer and does not (world:PORT), the search
index (index:*, search), storage (Survival's storage state) and notifications (notify). Each has a repair that asks first,
or says where to tap.
