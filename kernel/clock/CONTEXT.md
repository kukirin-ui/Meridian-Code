# Clock

The one clock of every Meridian page: one beat each second on the wall clock's second, which every repeating job in the page rides (the header's clock, live readings, state watches, polls). Nothing ticks while the page is hidden unless it asks to; it knows every job, how often it runs and how long it takes.

- Kind: rule · state: built · after: nothing · loaded in every app right after kernel/page

## Why

Each part of each page kept timers of its own: 49 setInterval in 33 files, at 250 ms, 400 ms, 450 ms, 900 ms, 1 s,
1.2 s, 1.5 s, 2 s, 3 s, 4 s, 5 s, 10 s, 15 s, 20 s, 30 s, 60 s and 90 s, many running while the page was hidden. The
header's clock jumped two seconds at a time because it shared a 2-second loop with the readings. One beat is cheaper
(the page wakes at most once a second), keeps everything on the same second, and can be seen: the roster lists every job.

## How to use it

```js
var job = MeridianClock.every(2, function (now) { ... }, { name: "core.health" });   // every 2 s while the page shows
job.stop();
MeridianClock.every(60, refresh, { name: "labs.runs", hidden: true });   // keeps running while the page is hidden
MeridianClock.after(5, retry, { name: "chat.retry" });                    // once, on the beat 5 s from now
MeridianClock.roster();                                                    // every job, its period, runs, last time, cost, errors
```

Periods are whole seconds. Something faster than a second is not a clock: frame-by-frame motion uses
requestAnimationFrame, a one-off delay (debounce, fade, retry under a second) keeps its setTimeout.

## Where it stands

- Core's page rides it completely (the header's clock, EZ and Monitor readings in one job a second, the Health,
  Security, ports, download and setup watches).
- The files still on their own timers are listed in `conf/own-timers.json` with how many each has; `tools/check/clockuse.py`
  fails on a new one and the list only shrinks.
- Core reads the phone every second while a page that shows readings asks (core/work PhoneReader), every 2 s otherwise,
  and not at all with no reader.
