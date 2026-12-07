# Self-check

Everything that is wrong, in one list: each problem in one sentence, why it matters, its repair or where the owner taps.

- Kind: service · state: built · after: checks/pulse, kernel/health, kernel/json (tests)

    SelfCheck.look(facts)   the old checks in the old order (Survival Mode, deep check, upkeep, setup, search, Termux's
                            permission, crashes, the day's errors, the roster, the pulse) and three new ones: model ports
                            that should answer and do not (world:<port>), a round trip through Termux (termux), the phone's
                            folder (folders)
    Catalogue               error text -> repair; never guesses
    Recovery                PASS, FAIL, UNRESOLVED, CANCELLED, BLOCKED, INFRASTRUCTURE_ERROR; the renderer window
    Roster                  each app against facts Core reads itself
    autoAllowed, summary, repairScore, beatFindings, stepOf, searchVerdict, plainWhy

Pure: whoever calls look() reads the facts. Two of them are here: PortProbe (GET /health on 127.0.0.1:<port>, 200 ready,
503 loading) and TermuxTrip (the echo job and what its answer means); sending the job is the bridge's work (phone/).

Same as old: golden/run.sh compiles the old MaintRules, Recovery and Roster unchanged, cuts the pure members out of
the old Maintenance unchanged (make_old.py), and records their answers on random cases; HealthSameAsOldTest checks every
one. The old MaintRulesTest, RecoveryTest, RosterTest and BeatTest's Health half are carried over (CarriedTest).

Not here yet: running the repairs (they need Core's stores, setup and Termux), the deep check itself (core).
