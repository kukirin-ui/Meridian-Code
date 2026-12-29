# Meridian Gaming

## What Gaming does
Gaming monitors and tunes the phone: CPU, GPU, memory, battery, heat and network. Its tabs are Home, Hardware, System,
Battery, Security and Tools. Home shows the live numbers (battery %, free memory, CPU clock, load), Hold, Test network speed and
Device care. It works through Termux, or through Meridian Core's helper or root.
<!-- covers: tabs -->

## Gaming setup
Setup shows whether Gaming reaches Termux and Meridian Core's helper (or root), with Get Termux, Fix Termux connection and Check
again. Reading the phone works without them; the controls that really stop another app or change the system (Isolate, the
tuning) need Meridian Core or root, and you see every command before it runs.

## Advanced tuning
Advanced settings (from Hardware, System or Battery) is one place for CPU, GPU, Thermal, Memory, Battery and General controls,
with one drawer per CPU cluster and GPU clocks apart. Hardware also has Share hardware report, ZRAM and Copy as Markdown.
Heat Guard is one for all five apps: Tuning shows its rule and opens it in Core.

## Isolate (task killer)
Isolate (Tools) frees the phone for one app: tick the app (or apps) you want to use, then Isolate now. Every other app you installed is
force-stopped through Meridian Core. Apps that came with the phone keep running, and so do System UI, phone and network, the keyboard,
the launcher, WebView, alarms, accessibility services, a VPN, Meridian Family and Termux. "Keep Play services" also keeps Google Play services (most
games use it for login and cloud saves). "Also stop Samsung and system extras" stops Bixby, Samsung Free, Tips and similar.
"Keep it isolated while the app is open" has Core check every 15 seconds and stop what starts again; it ends by itself 3 minutes after the app closes. Use it before a game or
long model work.

## Game profiles and benchmark
Game profiles detects your games and keeps a profile per game; "Auto-add new games" gives a game you install a profile by
itself. It can ask for write settings, Do Not Disturb access and the overlay bubble. Benchmark measures the phone itself: CPU
single, CPU multi, GPU and RAM (or Run all), keeps a History and can verify a result. It does not run a language model.

## Smart gaming (the least power that still holds the game)
Smart gaming (Tools) finds, per game and on this chip, the cheapest setup that keeps the game's frame rate. Core records each
session while the game is in front (frame times, load and clock per core, GPU, temperatures, battery power, the CPU time of the
game and of Chat's models); Gaming reads it when opened again. The Sweet Spot Finder tries one change at a time (models off the
game's cores, an FPS cap, Android's battery game mode, a lower refresh, a lower resolution) and keeps a change only when the 1%
low holds and energy per frame or heat drops. Silicon Fingerprint measures each core group (throughput, watts, throughput per
watt). Throttle Forecast learns the temperature at which this phone throttles. Postures: Keep, Efficient, Pause and Full
offload (closes everything else and stops all three models; costs heat, the battery guard watches it). Nothing changes before
you tap Play on the plan, and everything comes back when the game closes.

## Other Gaming pages
Tools also has Docs (getting started, advanced tuning, task killer), Links, Parallel, Privacy, Support and About. Security shows
the network posture. Settings has Look, Feel and Gaming's own options, including the refresh rate (Battery-saver 2 s, Normal 1 s,
Live 250 ms) and keyboard shortcuts.
