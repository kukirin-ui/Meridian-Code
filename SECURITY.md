# Security

Report a vulnerability privately to kalyx.solutions@proton.me.

Include:

- what you did
- the app and version
- the phone and Android version
- what you expected and what happened
- any log or setup report that shows the problem

In scope: the five apps (Core, Chat, Gaming, Parallel, NullCloud), Core's local services, and the scripts in this repository.

Local models, local files and local checks stay on the device. Something leaves the phone only through what the owner switches on: a web search or a page he asks for, a download, and online access for an outside agent. Online models are switched off in this release: Chat refuses every request to one.

## On-device security boundaries

- **Protected rootless Wireless Debugging elevation**: Core pairs once over Android 11+ Wireless Debugging via SPAKE2 (`libmeridian_spake2.so`) and starts a shell-user helper on a local socket protected by a per-session token, signature permission (`com.meridian.permission.ELEVATION`), and strict caller UID verification. Self-Test `qa.*` catalog entries are restricted to Core only, with whole-value argument validation.
- **Command Deck & Voice guards**: Deck automation (`meridian-deck.js`) blocks writes to password, token, key, secret, and risky fields, and prevents `press()`, `goPage()`, `takeGo()`, and cross-app `deck-go` from triggering risky or mutating controls. Aurora pre-fills actions without auto-executing them.
- **Online access** (Core > System > Online, off by default): an agent outside the phone reaches Meridian's tools through a tunnel only while the owner has it on. The gate listens on the phone's own address, each agent needs his Allow with a number shown on both sides (OAuth 2.1), and anything that runs or changes waits for his Allow every time. Nothing of a sign-in is stored.
- **Code a model writes for Media** is refused when it asks for the system, and what runs, runs under Node's permission model with the network taken away. This is a guard rail, not a sandbox against an attacker: without root Termux has no process isolation, so programs the owner allows elsewhere run with Termux's own rights.
- **Downloads** of engines and offered models are pinned by size and SHA-256; a model picked freely on Hugging Face is compared with the SHA-256 Hugging Face states.
- **Native file-write confirmation**: File creation, writes, renames, and deletions from Parallel and Deck require `NativeConfirm.ownPath` and an explicit native confirmation prompt (`file.write`). NullCloud shared inputs pre-fill and select the action without auto-running, and pending confirmations clear on pause.
