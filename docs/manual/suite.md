# Meridian Family: the suite

<!-- Aurora's manual. Every "## " section is one card in Core's Mind (id meridian-man-<file>-<section>), written by
     tools/gen/manual.py into docs/manual/manual.json, shipped inside Core and imported on every update (Refresh.java).
     Write plain sentences: Aurora says them as they are when no model runs. "<!-- covers: ... -->" lines are for
     tests/manualtest.js and never reach the card. -->

## What Meridian Family is
Meridian Family is five Android apps that work together on one phone, offline: Meridian Core, Chat, Gaming, Parallel and
NullCloud. Core is the owner: it keeps the family's knowledge, routes every model job, watches the phone's health and memory,
and repairs what it safely can. Chat runs the local language models. Gaming monitors and tunes the phone. Parallel puts Termux
to work (commands, builds, the debugger, Labs). NullCloud reads any web page or file the way you need it. Aurora is the
assistant in every app: she guides, answers and opens pages. There is no Meridian server and no account; something leaves the
phone only when you ask for it: a web search, a page, a download, or online access while you have it switched on. One thing
each app does by itself: at most every six hours it asks GitHub whether a newer release is out, unless its internet is off.

## How the apps talk to each other
Every app reaches Core through its bridges (MeridianData and the ports of MeridianBus). Knowledge, fixes, lessons, results and
episodes are written to Core and read from Core; no app keeps its own knowledge store or its own model routing. Core reads
which app sent a request from a PendingIntent Android signs, so one app cannot pretend to be another.

## Models and ports
One table in Core declares every model server: 8080 is the reasoning model, 8081 the worker with its adapters, 8082 a small
model on the processor, 8083 a small model on the graphics chip, 8087 a LiteRT-LM model. An app asks for a job, never a port;
Core's ModelGate picks the server. Three jobs wait for their one server: classify on 8081, judge and format on 8082. All others
take the first server that is up and free: chat 8080 then 8081, fix 8081 then 8080, reading and writing 8080, 8081, 8082, 8083,
8087; a failed server is skipped for 60 seconds. With no server free the job ends "no-model" and the app goes on without a model: NullCloud
still reads, and Aurora answers from the cards and this manual. Online models are switched off in this release: Chat refuses every request to one.

## Termux and Core's helper
Models, search by meaning, Parallel's sandbox and builds run in Termux (from GitHub or F-Droid, not Google Play) with Termux:API.
Core needs Android's permission "Run commands in Termux" (Core › Setup › Termux › Connect Termux, once). Core's helper is a
process that runs with ADB shell rights (or root): it lets Core read Android's own facts (memory per process, the app in front,
battery and heat) and do what an ordinary app cannot. Core › Setup › Security pairs it.

## Memory: how Meridian is protected
Core's memory guard samples the phone every 30 seconds (every 5 when memory is tight). Its states: normal, low (phone below
15% free, or Core itself above 380 MB) and critical (phone below 8% free, or Core above 550 MB). Since 3.0.30 (versionCode
152) Meridian's pages stay as important as their app at every state: Meridian is never offered to Android first. Under
pressure the pages drop what they can rebuild (caches, 3D detail). When the guard leaves normal, Core asks Android, through its
helper, which processes hold the most memory, and keeps the 8 biggest. Android can still end any app in a real emergency;
when it does, the Flight recorder says why and who held the memory.

## Where things are kept
Core's Mind is the one store: cards (proven, tested, unchecked, and yours), the full-text index, the mirror the apps read
fast, episodes, outcomes and the Trust Ledger (every change, with who and why). Settings and screens may keep a small cache
in the app; the truth is in Core. Cards are never deleted, only retired (restorable).

## Updates and releases
The five apps are updated together, one release for all. Each release has a version name (such as 4.1.3) and a versionCode that
always goes up (a bug-fix build keeps the name and raises the code). On every update Core puts the release notes and this
manual into its Mind (Refresh), runs Maintenance and the roster again, and writes one Trust Ledger line. An app on another
release than Core shows up in Health as "out of step with Core": update the family together.

## The orb, the Deck and the Flight recorder
Every app has the orb: tap it to open the Deck (the apps, pages, cards, the phone's state and Aurora). The orb › Flight
recorder lists every time an app stopped or Android ended its page: when, Android's own reason, what Core's memory guard saw
then and who held the memory. Health in Core collects the same into one list with what Repair does.

## Privacy
No Meridian servers and no accounts. Termux runs on this phone. Usage access is used only to know which app is in front and which apps
ran lately (Gaming's Isolate, Core's routing). Keys for online providers stay encrypted on the phone (online use is off).
Support mail goes only when you send it yourself.
