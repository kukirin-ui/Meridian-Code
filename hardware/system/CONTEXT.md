# System (the phone's readings)

Core's reading of the phone for the tlm.phone port: temperatures, memory, network. The one reader of these; Gaming, Chat
and the bench read it from Core (the owner's rule: telemetry comes from Core, no app keeps its own reader).

- Kind: service · state: built · after: hardware/bench, hardware/network, hardware/battery · web after: bus/ports, task-killer, kernel/page, phone/net-switch
- PhoneTlm.java: moved unchanged from Clean-Meridian (apps/core/.../work/PhoneTlm.java, 2.6.58) with its JVM test.
  json(helper output, at): the tlm.phone value from one helper run: Android's thermal service (dumpsys thermalservice,
  "Current temperatures from HAL": cpu, gpu, battery; cached values lose to live ones), /proc/meminfo, /proc/net/dev.

Decision (Master principle): Keep, Merge. The old code reads temperature in five places; this is the one that stays:
- here (Core, PhoneTlm): Android's thermal service, which works where /sys/class/thermal is closed;
- apps/chat/web/phone-page.js, live-gadget.js, autotune.js: each its own /sys/class/thermal loop with its own filter;
- apps/core/.../work/GamePosture.java's watcher: its own zone filter, kept there for now (it runs while a game is in
  front and logs its own file); to read from here when Core's helper loop is joined.
- engine/bench-runner/script/bench.sh (new, this rewrite): its own max over all zones. To read from here.
Not moved yet: the old test's port-rules check (PortRules, bus/ports): it comes back when bus/ports is moved.

SysFiles     the page's sysRead: /proc/meminfo and /sys/ only, no "..", 8 KB, links checked on the real path; moved
                 unchanged from the old shared Sys.read, its old test passes as SysFilesOld

## phone.read (web/meridian-phone-read.js)

What the phone is doing now, in words and numbers, from Core's one reading (tlm.phone). A value nobody gave is named as
unreadable and never made up. The phone's one temperature ("heat") is chosen in PhoneTlm.heat: the skin sensor, else the
hottest part inside, never the charger; every page shows that number.
