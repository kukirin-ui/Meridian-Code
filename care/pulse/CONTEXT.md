# Pulse

Every station's last beat (when it ran, whether it ended well, how long, a note, its last error) and what that beat means
for how often the station should run: OK, LATE, FAILING, OFF, NEVER, IDLE or DORMANT.

- Kind: store · state: built · after: kernel/json, bus/organism, bus/ports, kernel/facts · web after: library/card-search, library/learn-gate, library/mind, library/pack

## The code

src/main/java/meridian/checks/pulse/Pulse.java, tested in src/test (gradle :checks:pulse:test).

    mark(id, ok, ms, note, err)    written only when ok or the error changed, or the last beat is 10 minutes old;
                                   a station that ends well keeps its last error known
    off(id, off)                   switched off by the owner: OFF, not late
    judge(runs, everyMin, beat, now, upMs)
                                   only daily or weekly stations can be LATE or NEVER, and only when the phone was on for
                                   one and a half periods; the others are never late, their last result is all there is
    sentence(state, name, ...)     what Health and Aurora say

Store is the port to where beats are kept: Memory in tests.

## Who beats

The supervisor (os/supervisor) beats for every station it starts and sees end, so no station it runs is silent. In the
old system only 9 of the 45 listed parts ever beat.

## Where it was before

Clean-Meridian apps/core/.../mind/Beat.java (3.0.32): the rules unchanged; the Android storage (keyed ports) taken out.
golden/run.sh compiles the old Beat.java unchanged against small stubs and JVM org.json, and records its answers on
random cases (4,000 judged beats and sentences, 500 spans, 3,000 marks); PulseSameAsOldTest checks the new code gives
every one of them. Old BeatTest's first two tests are ported unchanged but for the names (PulseTest). Its third and
fourth test Maintenance (Health's findings and the repairs' score), which belong to the health station.

## The Board (one truth about the phone)

Merged here on 19 Dec 2026 (it was briefly core/board): Pulse already said how each part last ran; the Board says what
is true about each part now.

- `Fact` (`owner:part`, state `ok · working · missing · old · degraded · failed · off · unknown`, one sentence, have/want,
  evidence, repair, needsYou, checked, since), `Probe` (a station's cheap look at reality), `Board` (a report replaces
  the station's facts; changes are returned; a failed check is a fact and turns the others unknown), `Looks` (a probe
  looks again only when stale or poked; no loop).
- `CoreBoard` (Android) makes the probes named in station.json (`"probe"`, carried by the registry), publishes the Board
  (namespace `board`), and hands every change to whoever listens (Core's start-up hands the Journal in: core/ledger).
- Every service, store or endpoint has a probe or waits on `conf/no-probe-yet.json`, which only shrinks
  (tools/check/probes.py). Writing one: a pure look in the station's src/main/java (tested), a thin Android reader that
  implements `Probe`, `"probe"` in station.json and `care/pulse` in `after`.
