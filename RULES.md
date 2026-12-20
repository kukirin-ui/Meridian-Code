# How Meridian is built

Decided 2026-12-08, from how large systems are put together:
- NASA's F´ (flight software): a component is one folder (model, code, docs/sdd.md, test/ut); it declares its commands,
  telemetry, events and parameters; components talk only through ports; a topology assembles them into a deployment;
  a small framework (Fw) gives every component the basics. https://fprime.jpl.nasa.gov/latest/docs/user-manual/overview/development-practice/
- Fuchsia: a component's manifest declares what it uses, offers and exposes; a parent (realm) holds its children and routes
  capabilities between them. https://fuchsia.dev/fuchsia-src/development/components/connect
- Vertical slices: one feature is one folder with everything it needs; slices do not call each other.
  https://www.ssw.com.au/rules/vertical-slice-architecture

## The rules

1. One function is one station: one folder holds all of it. Nothing about a function lives anywhere else.
   station.json   what it is; commands (its buttons), readings, events, parameters; uses (what it needs) and offers
   CONTEXT.md     what it does, why, how, the decisions taken
   RULES.md       each rule and the test that proves it
   script/        the Termux scripts it runs, as real .sh files (never a script built inside code)
   conf/          its parameters and presets
   src/           its code and only its own helpers; src/test: its tests, run for real where it runs scripts
   data/ log/     what it keeps and what it writes
   Every area (kernel/, library/, front/ ...) has a CONTEXT.md too: a hand-written opening, then a "## Stations" list
   that check.py generates from the stations' station.json (751b6816).
2. Stations talk only through what they declare (uses, offers). A station never reaches into another's folder or code.
3. The kernel is the framework: JSON, files, running a command, text the way JavaScript read it. Basics only, no app logic.
4. Stations make modules (engine, storage, fetch, fixer, hardware ...); Core is the top station: it holds the modules and
   hands each job to the one that does it. The apps are readings, commands as buttons, and a dashboard on top of Core.
5. Each port is its own: its own build and preset (model, flags, environment), checked once against that build; no port
   uses another's build or settings. Which port a job goes to, and which one takes it when that port is down or busy
   (a backup), is the router's job (engine/router), not the port's.
6. No fixes. A wrong answer changes the station's spec, its rules and its test, then its code. Nothing is patched around.
7. The old code (Clean-Meridian) is a source of facts (measured numbers, llama.cpp's flag names), never of behaviour to copy.
