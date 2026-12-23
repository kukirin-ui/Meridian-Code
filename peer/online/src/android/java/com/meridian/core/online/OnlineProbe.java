package com.meridian.core.online;

import android.content.Context;
import java.util.Collections;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/** Online access for the Board: whether the gate for an agent outside is open, whose doing it is that it shut, and what waits. Off is not a problem. */
public final class OnlineProbe implements Probe {
    public OnlineProbe(Context c) { }

    @Override public String owner() { return "peer/online"; }
    @Override public long maxAgeMs() { return 5_000L; }

    @Override public List<Fact.Draft> look() {
        String[] s = OnlineApi.words();
        return Collections.singletonList(Fact.draft("gate", Fact.State.valueOf(s[0]), s[1]));
    }
}
