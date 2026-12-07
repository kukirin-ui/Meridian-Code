# Pulse

Every station's last beat (when it ran, whether it ended well, how long, a note, its last error) and what that beat means
for how often the station should run: OK, LATE, FAILING, OFF, NEVER, IDLE or DORMANT.

- Kind: store · state: built · after: kernel/json (tests only)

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
