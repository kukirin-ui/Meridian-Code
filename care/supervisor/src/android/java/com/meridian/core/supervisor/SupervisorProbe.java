package com.meridian.core.supervisor;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.os.supervisor.Supervisor;

/** The Supervisor's look for the Board: each part it keeps alive, and whether it runs, waits for its restart, or was given up. */
public final class SupervisorProbe implements Probe {
    public SupervisorProbe(Context c) { }

    @Override public String owner() { return "care/supervisor"; }
    @Override public long maxAgeMs() { return 10_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        Map<String, Supervisor.State> s = CoreSupervisor.states();
        if (s.isEmpty()) { out.add(Fact.draft("watch", Fact.State.WORKING, "The Supervisor starts watching 30 seconds after Core starts.").evidence("no look yet")); return out; }
        for (Map.Entry<String, Supervisor.State> e : s.entrySet()) {
            String part = e.getKey().replace(':', '-'), what = e.getKey().replace("port:", "Port ");
            switch (e.getValue()) {
                case RUNNING: out.add(Fact.ok(part, what + " runs; the Supervisor brings it back if it stops.")); break;
                case STOPPED: out.add(Fact.draft(part, Fact.State.WORKING, what + " stopped; the Supervisor restarts it.")); break;
                case GIVEN_UP: out.add(Fact.failed(part, what + " did not stay up").evidence("Core started it " + CoreSupervisor.INTENSITY + " times in 10 minutes and stopped trying").repair(e.getKey())); break;
                default: out.add(Fact.draft(part, Fact.State.WORKING, what + " is being started."));
            }
        }
        return out;
    }
}
