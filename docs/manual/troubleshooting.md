# Troubleshooting

<!-- One section per problem Core can see. tests/manualtest.js checks that every finding id in Maintenance.java and every
     rule key in MaintRules.java is covered by a "covers:" line here, so a new problem cannot ship without its answer. -->

## The phone is almost out of space
<!-- covers: storage, space -->
Core then takes only small writes, so new cards and learning wait (Survival Mode: Storage critical). Repair runs the
Caretaker's upkeep: it compacts the knowledge and gives space back; your files are never touched. If it comes back, free space
on the phone (old downloads, models you no longer use in Core › Models).

## Core's knowledge failed its check, or a database is damaged
<!-- covers: recovery, corrupt, deepcheck -->
The apps' writes wait until the check passes, so nothing wrong spreads (Survival Mode: Recovery). Repair checks the knowledge
database and the Trust Ledger again. The full check also runs by itself, usually while the phone charges; Health reminds you
when it is old. Cards are never deleted, so a check does not lose your knowledge.

## One part of Core is isolated
<!-- covers: degraded -->
The rest works (Survival Mode: Degraded). Health names the part. Repair checks the knowledge database and the Trust Ledger
again; if the part stays isolated, the Flight recorder has its error.

## Part of the last upkeep failed
<!-- covers: care -->
Health lists which steps failed. Repair runs the Caretaker's upkeep again. Core › System › Upkeep › Run upkeep does the same.

## Termux or Termux:API is not installed
<!-- covers: setup:termux, setup:termuxapi -->
Models, search by meaning, Parallel's sandbox and builds need Termux and Termux:API from GitHub or F-Droid (not Google
Play: that Termux is old and cannot be connected). Core › System › Setup installs both for you.

## Core is not allowed to run Termux commands
<!-- covers: setup:connect, termuxperm -->
Android must allow Core to run commands in Termux. Core › System › Termux › Connect Termux (once). If it is still refused:
Android Settings › Apps › Meridian Core › Permissions › Additional permissions › Run commands in Termux. Parallel, Chat and
Gaming need the same permission for their own Termux work.

## Termux is installed but Core cannot connect
<!-- covers: termux:connection -->
Open Core › System › Termux and tap Connect Termux or Reconnect Termux. Core sends a real
`echo MERIDIAN_OK` command through its existing Termux worker; CONNECTED means Termux returned the expected result.
If the page says Termux is missing, install Termux and Termux:API. If it asks for permission, allow Core's
Run commands in Termux permission in Android app permissions. If it reports that external commands are disabled,
open Termux and enable `allow-external-apps`, then reconnect. DISCONNECTED is not the same as ADB wireless debugging:
ADB pairing under Core › System › Security does not grant Termux command access.

## A download waits for Wi-Fi, or Core's internet is off
<!-- covers: setup:mobile, setup:offline, offline -->
Models download by themselves on Wi-Fi. On mobile data, Setup asks each time and says how much there is to download: Use mobile
data starts it now, Wait for Wi-Fi goes on by itself when the phone is on Wi-Fi. While it waits, Core › System › Setup has a
"Download on mobile data" button. "No internet when something needed it" means Wi-Fi or mobile
data was down, or a switch is off: each app has its own in Settings › Internet, and hard offline is in Core › System › Network.

## The Croatian translator cannot be downloaded
<!-- covers: setup:translator -->
The pack (about 30 MB) comes from Mozilla's storage once, while the Translator is on. The step says what failed: usually there
was no internet, or a VPN or Private DNS was in the way. Core tries again when it starts. It is optional: Meridian works without it.

## Setup stopped half-way, or a download arrived damaged
<!-- covers: setup:step, checksum, setup -->
Health says which step stopped and the last error. Repair "Continue setup" goes on from there and downloads again a model that
failed its checksum.

## Search by meaning is not running
<!-- covers: search -->
Search by meaning runs in Termux on two local ports: the embedding model server on port 8084 (~/.meridian/ports/8084/bin/llama-server
with Qwen3-Embedding-0.6B-Q8_0.gguf in ~/models/ and settings in ~/.meridian/search.conf) and the vector search index on port 8086
(~/.meridian/bin/vector-search-server.py, started by search-up.sh). Plain word search always works even when semantic search is off.
To diagnose or fix: check Core › System › Setup steps 1 to 5 (Required) and tap Run setup if port 8084's binary, the embedding model, or the
search index is missing, or use Health › Repair to start search again. Logs are written to ~/.meridian/ports/8084/server.log
and ~/.meridian/logs/setup-search-start.log. If Termux gave no answer, check Termux permissions and allow-external-apps.

## A program Termux needs is missing or broken
<!-- covers: missingtool, termuxagain -->
Seen as "command not found", "No module named", "CANNOT LINK EXECUTABLE" or a missing shared library. Repair runs Termux's part
of setup again: it reinstalls the missing packages and tools.

## Chat's model server was not running
<!-- covers: chatmodel -->
Open Chat: it starts its model server by itself. Until then model jobs go to the next free server (chain jobs) or go on without
a model; Aurora answers from the cards and this manual.

## An app stopped, or Android ended a page
<!-- covers: crash, memory -->
The orb › Flight recorder keeps each stop with Android's own reason, what Core's memory guard saw and who held the memory.
"Android ran out of memory" is not a fault in your data: close heavy apps (games, the camera) before long model work, pick a
smaller model in Chat › Tweaks, or stop background apps in Gaming › Isolate. Since 3.0.30 (versionCode 152) Meridian's pages are
never offered to Android first; if the record names a big process that is not Meridian, that app held the memory. Mark as seen
clears the item; tell Aurora if it happens again.

## An app is out of step with Core
<!-- covers: roster -->
That app is on another release than Core, or has not checked in. Open it once; if it is on another release, update the family
together (one release for all five apps).

## Part of an app did not start
<!-- covers: roster-miss -->
A script of that app was not found or stopped while the page started; the rest of the app works, but what that part does is off
until it starts. Health names the files. Update the app to a complete build of this release; its Flight recorder has the error.

## A part of Meridian is late, has never run, or failed
<!-- covers: beat -->
Every part of Meridian reports its pulse to Core: when it last ran, whether it ended well and its last error. A part with a
schedule (the Caretaker and the daily learning look every day, the deep check every week) is late when it missed more than
half a period while the phone was on; a part that runs only when it is used is never late, Core only shows how it last
ended. Where a real repair exists, Health offers it (the Caretaker runs again, the deep check runs, search starts again).
Where none exists there is no Repair button: ask Aurora about that part and she says what it does and what to try. A part
the owner switched off is shown as off, not as broken.

## An error Core does not know yet
<!-- covers: unknown -->
Core will not guess at a repair. If it keeps coming back, copy the text from the Flight recorder to the owner so a rule can be
added. Aurora can look for a card that matches it in the family's knowledge.

## A model answer is slow, or stops
<!-- covers: slow -->
Each model job's route (job, port, every server tried and why) is in Core. A seat job waits for its own server while another
app uses it; a chain job takes the next free one. If answers stop on long work, the phone is short on memory or hot: see the
Flight recorder, Gaming's heat numbers and Chat › Tweaks.
