# Meridian — Function Notes, filled from the repository

Your notes, with what the old code really has (Clean-Meridian, branch 300-foundation, read on 2026-12-08) and the
decision for each function under the Master Architecture Principle (keep, connect, move, merge, upgrade, split, archive,
remove). Facts from the repository are marked **repo**; suggestions are marked **proposed**. "On my phone" stays yours:
nothing here comes from your phone.

---

# Hardware

## hardware/cpu-clusters
- **repo:** nothing reads CPU topology as its own part. The file the map had placed here, `apps/chat/web/cluster-switch.js`
  (and a copy in Parallel that is not loaded), is the **multi-phone cluster** (nodes.json, the fabric daemon, power.req),
  not CPU clusters. It was misplaced in the map: moved to **peer/mesh** today.
- **repo:** big/little and frequencies are read in pieces: Gaming's Silicon Fingerprint measures the efficiency cores
  (`effMask` in `GamePosture.java`), Chat's autotune and live gadget read cpufreq in their own shell loops.
- **Decision:** Split (one reader in Core, from those pieces) — **proposed**, not built.

## hardware/temperature
- **repo:** five readers today:
  1. Core `work/PhoneTlm.java` — Android's thermal service (`dumpsys thermalservice`, HAL types cpu/gpu/battery), through
     Core's elevated helper. Works where `/sys/class/thermal` is closed (the old code's own comment: closed on many phones).
  2. `apps/chat/web/phone-page.js` — its own loop over thermal_zone*, plus dumpsys.
  3. `apps/chat/web/live-gadget.js` — own loop, CPU-like zones, max.
  4. `apps/chat/web/autotune.js` — own loop, CPU-like zones incl. *cluster*, max.
  5. `GamePosture.java` watcher — own loop, its own zone list.
- **Decision:** Merge into one: **PhoneTlm stays the reader** (Core, `tlm.phone` port). **Done today:** moved unchanged
  into `hardware/system` with its old test. The other four are to read from it. Your notes' temperature function is
  this station, not a new one.
- **Note:** the new `bench.sh` added a sixth loop. A Termux script cannot call dumpsys without shell rights, so the bench
  keeps a sysfs read until Core's helper serves it; it is listed as a duplicate to remove.

## hardware/heat-guard
- **repo:** the battery heat guard exists in `GamePosture.java` (`guard`: past N °C Core caps the screen at 60 Hz until
  the game closes). Safeguard/Heat Guard settings also appear in `apps/gaming/web/gaming-helper.js`,
  `apps/core/web/hub-helpers.js` and Core's `mind/Suite.java` (suite state).
- **Decision:** Keep (the guard in GamePosture) + Connect (one owner of the limits; the page and the hub only show and
  set them). **Done today:** GamePosture moved unchanged into `hardware/profiles` with its old test.

## hardware/game-bubble
- **repo:** it exists in Gaming's smali: `apps/gaming/android/smali/com/meridian/shell/GameBubbleService.smali` (an
  earlier search of Java/Kotlin/web only missed it), with `ProfileWatchService.smali` watching for games.
- **Decision:** Move: written in Java from that smali, like the task killer.

## hardware/task-killer
- **repo:** `killApps`, `killTargets`, `killerList` live only in **Gaming's smali** (`MainActivity$Deck.smali`, `Y.smali`, `X.smali`).
- **Done:** written in Java from that smali, behaviour kept (`hardware/task-killer`: rules in Killer.java with tests,
  Android calls in KillerAndroid.java for the app shell).
- **Found in the smali:** it used Android's killBackgroundProcesses only below Android 14, so on your S26 (Android 16) it
  stopped nothing. Next: stop through `phone/elevation` (am force-stop), same rules.

## hardware/memory-guard (not in your notes; exists)
- **repo:** Core's Memory Governor `mem/MemoryGovernor.kt` + `mem/MemRules.kt` (with `MemRulesTest`): NORMAL/LOW/CRITICAL with
  hysteresis, trim signals, `tlm.mem` port, the page's renderer priority.
- **Decision:** Keep + Move. It is Kotlin; Meridian-Code builds Java only so far, so it moves when the build gets Kotlin
  or is moved line for line to Java with its test.

---

# Phone

## phone/elevation
- **repo:** Core's own elevation module `apps/core/android/elevation/` (Elevation, ElevationService, pair/AdbConnectionManager,
  crypto, net, DebugPortPolicy, LinkTokens) and `work/Elev.java` (the one path for every elevated command).
- **Decision:** Keep + Move (Android module, with the app shell). The allow-list and audit rules from your notes are
  checked against it when moved.

## phone/internet-switch
- **repo:** `work/CoreVpn.java` — hard offline: Android's own VPN with no server; the Meridian apps' and Termux's traffic is
  dropped; loopback and the local network still work; one VPN at a time. Plus `askNet`, `netOnline`, `vpnActive`,
  `netProbe`, `networkPosture`, `netEvidence` in the bridges and `Mind.netAllowed` (per-app policy).
- **Decision:** Keep + Move. Your rule "main off overrides per-app on" matches CoreVpn (it routes every listed app).

---

# Fetch

## fetch/nullcloud-fetcher
- **repo:** NullCloud's Java: `NcRadar.java` (radar/morning pull), `NcStudio.java` (fetch, studio), web
  `nullcloud-studio.js`; bridge methods fetch, webGet, meshReadPage, browse, part, radar, download, dlStatus, dlCancel.
- **Decision:** Keep + Move. **The 11 things, sites and the morning pull: still yours to fill** (the repo has the code,
  not your list).

---

# Voice

## voice/aurora
- **repo:** Core `auralis/` (18 files, Kotlin): AuralisWake (sherpa-onnx keyword spotter, the 8 s rule, push to talk,
  your measured 6/8 and "Laura and Dora"), AuralisEars, SpeechGate, Dsp, AuralisVoice (Kokoro v1.0 via sherpa-onnx;
  her mix Aoede 60 % + Isabella 40 %; model let go after 3 idle minutes), AuralisText, AuralisG2P, AuralisLexicon,
  Learning, AuralisService/Start/Keep/Store.
- **Decision:** Keep + Move (Kotlin, with the app shell). Your notes' rules are the old code's rules word for word.

---

# Cloud

## cloud/api-platforms
- **repo:** Chat's `CloudGate.java` (content://com.meridian.chat.cloud): Chat owns the platforms; keys in Chat's SecretStore
  (Android Keystore); calls seat, seat.set, chat, cancel, adopt; signature permission FAMILY_RUN; no key ever leaves Chat.
  Web: `chat/web/connectors.js`, `parallel/web/meridian-cloud.js`.
- **Decision:** Keep + Move. Matches your rules; the platform list is yours to fill.

---

# What moved today (Meridian-Code, unchanged code, old tests passing)
- `hardware/system` ← PhoneTlm.java + PhoneTlmTest (the port-rules line returns with bus/ports)
- `hardware/profiles` ← GamePosture.java + GamePostureTest (ModelGate in the test is now engine/router's Router)
- map fix: cluster-switch.js → peer/mesh
