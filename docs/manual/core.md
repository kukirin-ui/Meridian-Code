# Meridian Core

## What Core does
Core is the family's privileged coordinator. It owns the shared Mind and Trust Ledger, routes model work through the
shared router, runs the helper, Caretaker and Maintenance, guards memory, manages Termux/model setup and hosts Aurora's
settings. Core's page uses a UEFI-style setup layout: EZ Mode for the overview and Advanced Mode for the detailed tabs.
The other family apps remain separate Android apps; Core coordinates them rather than embedding their function pages.

## Core's screens
Core has two views, switched at the top: EZ Mode (one screen of boxes: the phone, processor, graphics, memory, storage,
health, battery, Aurora) and Advanced Mode with eight categories. Above both stand your apps: Chat, Parallel, Gaming and NullCloud,
each with what it does now (Ready, Working, Open it once, Needs update, Not installed); a tap opens it, the arrow shows more.
Main has Overview. Device has Platform, Monitor, Heat Guard, Governor and, under More, Network. Models draws the models first: Memory shows the
phone's memory as layers with what each model holds, Speed has a point for every answer they gave, in any app; a touch says the numbers.
Under it is one line for each model port with Start or Stop; open a line for its
details, and "Models on the phone" for the files. Health has Health, Self-Test and Eye, and under More Upkeep, Board and
Survival. Knowledge shows the Mind and the fix library, and under More Learning.
Assistants has Aurora, Claude, Online access, What it did and Found. Look has the theme of all five apps and this screen. Setup has
Setup, Termux and Security. A change of look waits for Save & Exit; Aurora's switches act at once.
<!-- covers: settings -->

## Health and Maintenance
Health says how many things need you and shows only those, one line each; open a line for what happened and what Repair does. What
Core can repair it repairs by itself (at most 3 tries a day each, never while suspended, never your files) and shows under "Core is on
it". Small notes stay out of sight: one line counts them, and Aurora knows them all when you ask. "Core repairs by itself" can be
switched off: then it only tells you. "Not needed" on a model port without a model hides it until its ports change. Repairs
Core knows: storage (compact the knowledge), deepcheck (check the knowledge database and the Trust Ledger), search (start
search by meaning again), termuxagain (run Termux's part of setup again) and setup (continue setup, download a damaged model
again). An error no rule matches is shown as "Core does not know this error yet", never guessed at.

## Termux connection and Meridian setup
Core › Setup › Termux has Connect Termux / Reconnect Termux. Core verifies the connection by sending a bounded
`echo MERIDIAN_OK` job through its existing `RUN_COMMAND` worker and waits for Termux's result. The page shows CONNECTED,
CONNECTING, DISCONNECTED or NOT CHECKED, plus the last check time and a reason when the command cannot run. An installed
Termux app is not treated as connected: Core also needs Termux:API and Android's Run commands in Termux permission. If the
permission is missing, allow it in Android's app permissions and retry. If Termux refuses external app commands, enable
`allow-external-apps` in Termux and reconnect. This is a command handshake, not a persistent socket; ADB wireless debugging
under Core › Setup › Security is a separate connection.

On a new phone Core sets everything up without the repository: it hands Termux the search tools, the knowledge cards and the
setup script over a one-off local channel. Tapping "Run setup" installs what is missing, end to end, and shows a live status line and progress bar while each step runs,
plus any step error or wait reason. "Install everything" does the same and then goes on by itself with every other package
Meridian can use: the Coder's tools, Kotlin, Rust, Go, Lua, Ruby, Perl, PHP and ffmpeg. It is a large download. If setup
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
- Step 6 (Optional): The Coder's tools and other languages (binutils, radare2, openjdk-21, clang, make, kotlin, rust, golang,
  lua54, ruby, perl, php and ffmpeg, plus jadx fetched on first decompile).
  Never required for setup to be complete.
- Step 7 (Optional): Chat's own model (Qwen3.5-4B and Meridian's 14 adapters). Asked once, or downloaded later from Setup.

If setup stops or fails, the Setup screen shows the exact error on the step that stopped, and Health's "Continue setup" resumes
from where it left off.

## Mind and the Caretaker
Core's Mind holds the cards, the index, the mirror, episodes and the Trust Ledger. The Caretaker does the upkeep: it
compacts the knowledge, checks it (the deep check usually runs while the phone charges) and publishes the state for Health.
Core › Health › Upkeep shows the last run, and Run upkeep runs it now; Core › Health has the full check.

## Constitution and Survival Mode
The Meridian Constitution ships inside Core read-only: the rules every app, learner and model obeys, each with what enforces
it (models never override mandatory tests or validation; an app cannot raise a card's trust above SOURCE). Survival Mode is
Core's state, what still works when something is wrong: Online (everything works), Degraded (one service is isolated, the rest
works), Storage critical (only small writes; space-hungry upkeep waits) and Recovery (the apps' writes wait while Core checks
its knowledge). Core › Health › Survival shows the state and why.

## Core's helper and routing
The helper runs with ADB shell rights (or root) and answers Core's calls only. Through it Core reads the app in front, memory
per process and the phone's state, and does what Android does not let an app do. Core routes every model job from the table
built from the ports and the jobs, and writes each route (job, port, every server tried and why) so a slow or missing answer can be traced.

## The switches without a button
The internet for the whole family, the internet for Core, each app's helper and the Translator have no button on a screen.
Core watches them: when one is off, Core › Health says which one and what waits because of it, and Switch it on again turns it
back on. Core never does that by itself. You can also tell Aurora in any app: "turn on the translator", "turn off the gaming
helper", "internet for the family on", or ask "what is switched off". She asks before she switches one off.

## The Translator
It turns your Croatian into English for a local model and the answer back into Croatian, on the phone. It comes switched off;
tell Aurora "turn on the translator" and Core fetches the Croatian pack once (about 30 MB). Write with č, ć, š, đ and ž: a
text without them goes to the model as you wrote it, because the translator would misread it. It is a small model and can get
a detail wrong, even a "not", so for code and numbers read the English original as well.

## Online access for an agent
Core › Assistants › Online access lets an online agent that speaks MCP (Claude, ChatGPT or another) use Meridian's tools over the
internet. It is off until you switch it on, it shuts by itself after the hours you chose, and each start has a new address.
Cloudflare makes a new address known late, mostly within ten minutes: the page counts how long, and switching it off begins the
wait again.
A new agent waits for your Allow with a number that both sides show. Reading is free; anything that runs or changes asks you
every time and names exactly what it is. For commands the question has a second button, For 30 minutes: then ordinary commands run
without asking for that long, and one that deletes, installs, sends something out or touches keys still asks. Send out ends it at once. This is the opposite direction of an online model: here an agent outside uses your
phone's tools. Online models inside Chat stay switched off.

## What Core does in the background
When you leave Core its page is paused. What keeps running: WorkService (jobs the apps send), the helper and the data
providers (they only answer calls), the memory guard's sampling, scheduled upkeep, Auralis only if voice is on, and the VPN
only if you turned it on. The paused page still holds some memory; the memory guard watches it.
