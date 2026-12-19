package com.meridian.core.mem;

import android.content.Context;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/** The Governor's look for the Board: the share of the phone in use and every job running, paused or waiting, with why. */
public final class GovernorProbe implements Probe {
    private final Context c;
    public GovernorProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "hardware/memory-guard"; }
    @Override public long maxAgeMs() { return 5_000L; }

    @Override public List<Fact.Draft> look() {
        CoreGovernor.readPhone(c);
        CoreGovernor.governor().tick(System.currentTimeMillis());
        return CoreGovernor.governor().facts();
    }
}
