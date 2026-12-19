package com.meridian.core.elevation;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/**
 * Core's elevated shell for the Board (phone/elevation: wireless debugging paired with Core, then Core's own shell
 * server): whether it is running now, paired but not connected, or never paired. Without it Core still works; what
 * needs it (stopping other apps, some game postures, granting the VM permissions) asks first. It reads only.
 */
public final class ElevationProbe implements Probe {
    private final Context c;
    public ElevationProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "phone/elevation"; }
    @Override public long maxAgeMs() { return 30_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        Elevation e = Elevation.get(c);
        int s = e.state();
        String ev = "state " + s + (e.paired() ? ", paired" : ", not paired");
        if (s == Elevation.STATE_UNSUPPORTED) out.add(Fact.draft("shell", Fact.State.OFF, "This phone cannot give Core an elevated shell (no wireless debugging).").evidence(ev));
        else if (s == Elevation.STATE_RUNNING || s == Elevation.STATE_CONNECTED) out.add(Fact.ok("shell", "Core's elevated shell is " + (s == Elevation.STATE_RUNNING ? "running" : "connected") + ".").evidence(ev));
        else if (e.paired()) out.add(Fact.draft("shell", Fact.State.OFF, "Core is paired for an elevated shell but not connected now; Core's page › Elevation connects it when something needs it.").evidence(ev));
        else out.add(Fact.draft("shell", Fact.State.OFF, "Core has no elevated shell: wireless debugging is not paired. What needs it asks first; Core's page › Elevation pairs it.").evidence(ev));
        return out;
    }
}
