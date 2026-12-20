# Supervisor

Restarts a station that dies, by its rule; past its limit it leaves it stopped and records why.

- Kind: service · state: built · after: core/work, care/survival, core/ledger, care/pulse

## The code

src/main/java/meridian/os/supervisor/Supervisor.java, tested in src/test (gradle :os:supervisor:test).

    restart rule   PERMANENT always · TRANSIENT only after an error · TEMPORARY never
    limit          at most `intensity` restarts within `periodMs`; one more and the station is GIVEN_UP, the others go on
    strategy       ONE_FOR_ONE only the dead station · REST_FOR_ONE it and every station started after it
    wait           1 s before a restart, doubling while restarts are inside the period, at most 60 s
    exited()       decides and records · apply() stops and starts (after the wait) · reset() after a fix

Starter (how a station is started and stopped), Recorder (where decisions go: the Trust Ledger's fields) and Beats (the
pulse: every start and every end, with how long it ran) are ports.

## Where it comes from

Erlang/OTP's supervisor (restart types, intensity and period, one_for_one and rest_for_one), with one change: the limit
counts per station, not for the whole supervisor, so one station that keeps dying is stopped alone. Nothing in
Clean-Meridian did this: a world that died stayed dead until the user started it again.
