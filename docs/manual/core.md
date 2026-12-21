# Meridian Core

## What Core does
Core is the family's privileged coordinator. It owns the shared Mind and Trust Ledger, routes model work through the
shared router, runs the helper, Caretaker and Maintenance, guards memory, manages Termux/model setup and hosts Aurora's
settings. Core's page uses a UEFI-style setup layout: EZ Mode for the overview and Advanced Mode for the detailed tabs.
The other family apps remain separate Android apps; Core coordinates them rather than embedding their function pages.

## Core's Settings
Settings (the gear) has these sections: Theme (System, Dark, Light, OLED; Theme Studio), Colour, Voice studio, Window,
Motion and Motion level (High, Mid, Low, Off), Showcase, Haptics, Termux windows (a small window for every Termux command, in all five apps), Smoothness (measures this page on the phone for 20 seconds), Health, Meridian setup, Presets, Termux (Connect / Reconnect Termux, live connection state and last check),
Self-test (Run self-test, Copy report), Knowledge (Merge, Merge all), Helpers, internet & heat limits, Mind & Caretaker
(Run now, Check now), Constitution & Survival Mode, and Licenses and Report a problem.
<!-- covers: settings -->

## Health and Maintenance
Health is Core's one list of what needs you (level 2) and what is worth a look (level 1); the top line says "All good.
Nothing needs you." when the list is empty. Each item says what happened and what Repair does. Maintenance runs in two modes:
Read (it only looks) and Read-write (it may do safe repairs by itself, at most 3 tries a day, never while suspended). Repairs
Core knows: storage (compact the knowledge), deepcheck (check the knowledge database and the Trust Ledger), search (start
search by meaning again), termuxagain (run Termux's part of setup again) and setup (continue setup, download a damaged model
again). An error no rule matches is shown as "Core does not know this error yet", never guessed at.

## Termux connection and Meridian setup
Core › Settings › System › Termux has Connect Termux / Reconnect Termux. Core verifies the connection by sending a bounded
`echo MERIDIAN_OK` job through its existing `RUN_COMMAND` worker and waits for Termux's result. The page shows CONNECTED,
CONNECTING, DISCONNECTED or NOT CHECKED, plus the last check time and a reason when the command cannot run. An installed
Termux app is not treated as connected: Core also needs Termux:API and Android's Run commands in Termux permission. If the
permission is missing, allow it in Android's app permissions and retry. If Termux refuses external app commands, enable
`allow-external-apps` in Termux and reconnect. This is a command handshake, not a persistent socket; ADB wireless debugging
under Security is a separate connection.

On a new phone Core sets everything up without the repository: it hands Termux the search tools, the knowledge cards and the
setup script over a one-off local channel. Tapping "Run setup" (or "Install everything missing") runs the full setup
end-to-end and shows a live status line and progress bar while each step runs, plus any step error or wait reason. If setup
waits on mobile data, tap "Download on mobile data" on the Setup screen.

Manual install order on Core › Setup (if installing item by item instead of Run setup):
- Step 1 (Required): Termux and Termux:API (from GitHub releases via Set up Termux or F-Droid), Android's "Run commands in
  Termux" permission, and allow-external-apps in Termux.
- Step 2 (Required): Packages in Termux (llama-cpp, python, nodejs, npm, curl, git, unzip, rsync, openssl, vulkan-loader-android,
  and termux-api).
- Step 3 (Required): Embedding model (Qwen3-Embedding-0.6B-Q8_0.gguf in ~/models/).
- Step 4 (Required): Model ports (per-port binaries under ~/.meridian/ports/PORT/bin/llama-server, including port 8084 for
  embeddings). If a ready-built prebuilt engine is not published yet, setup falls back automatically to Termux's llama-server
  package so port 8084 and the other ports still install cleanly.
- Step 5 (Required): Search index (port 8086 vector-search-server.py paired with port 8084 embedding server, started by
  search-up.sh and configured in ~/.meridian/search.conf).
- Step 6 (Optional): The Coder's tools (binutils, radare2, openjdk-21, clang, make, plus jadx fetched on first decompile).
  Never required for setup to be complete.
- Step 7 (Optional): Chat's own model (Qwen3.5-4B and Meridian's 14 adapters). Asked once, or downloaded later from Setup.

If setup stops or fails, the Setup screen shows the exact error on the step that stopped, and Health's "Continue setup" resumes
from where it left off.

## Mind and the Caretaker
Core's Mind holds the cards, the index, the mirror, episodes and the Trust Ledger. The Caretaker does the upkeep: it
compacts the knowledge, checks it (the deep check usually runs while the phone charges) and publishes the state for Health.
Mind & Caretaker in Settings shows the last run; "Run now" runs it, "Check now" runs the full check.

## Constitution and Survival Mode
The Meridian Constitution ships inside Core read-only: the rules every app, learner and model obeys, each with what enforces
it (models never override mandatory tests or validation; an app cannot raise a card's trust above SOURCE). Survival Mode is
Core's state, what still works when something is wrong: Online (everything works), Degraded (one service is isolated, the rest
works), Storage critical (only small writes; space-hungry upkeep waits) and Recovery (the apps' writes wait while Core checks
its knowledge). The switch in this section suspends Core's own repairs.

## Core's helper and routing
The helper runs with ADB shell rights (or root) and answers Core's calls only. Through it Core reads the app in front, memory
per process and the phone's state, and does what Android does not let an app do. Core routes every model job from the table
in docs/ports.json and writes each route (job, port, every server tried and why) so a slow or missing answer can be traced.

## What Core does in the background
When you leave Core its page is paused. What keeps running: WorkService (jobs the apps send), the helper and the data
providers (they only answer calls), the memory guard's sampling, scheduled upkeep, Auralis only if voice is on, and the VPN
only if you turned it on. The paused page still holds some memory; the memory guard watches it.
