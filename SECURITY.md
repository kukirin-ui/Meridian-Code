# Security

Report a vulnerability privately to kalyx.solutions@proton.me.

Include:

- what you did
- the app and version
- the phone and Android version
- what you expected and what happened
- any log or setup report that shows the problem

In scope: the five apps (Core, Chat, Gaming, Parallel, NullCloud), Core's local services, and the scripts in this repository.

Nothing is sent off the phone by design. Local models, local files, and local checks stay on the device.

## On-device security boundaries

- **Protected rootless Wireless Debugging elevation**: Core pairs once over Android 11+ Wireless Debugging via SPAKE2 (`libmeridian_spake2.so`) and starts a shell-user helper on a local socket protected by a per-session token, signature permission (`com.meridian.permission.ELEVATION`), and strict caller UID verification. Self-Test `qa.*` catalog entries are restricted to Core only, with whole-value argument validation.
- **Command Deck & Voice guards**: Deck automation (`meridian-deck.js`) blocks writes to password, token, key, secret, and risky fields, and prevents `press()`, `goPage()`, `takeGo()`, and cross-app `deck-go` from triggering risky or mutating controls. Aurora pre-fills actions without auto-executing them.
- **Native file-write confirmation**: File creation, writes, renames, and deletions from Parallel and Deck require `NativeConfirm.ownPath` and an explicit native confirmation prompt (`file.write`). NullCloud shared inputs pre-fill and select the action without auto-running, and pending confirmations clear on pause.
