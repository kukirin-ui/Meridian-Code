package com.meridian.core;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/**
 * Core's start for the Board: whether every part CoreApp joins at start joined (CoreApp.step). A part that threw is
 * FAILED with its name; Core goes on without it, so its station's own facts may also say so. It reads only.
 */
public final class CoreStartProbe implements Probe {
    public CoreStartProbe(Context c) { }

    @Override public String owner() { return "front/core"; }
    @Override public long maxAgeMs() { return 60_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        List<String> bad = new ArrayList<>(CoreApp.WIRE_ERRORS);
        int n = CoreApp.STEPS.get();
        if (bad.isEmpty()) { out.add(Fact.ok("start", "All " + n + " of Core's parts joined when Core started.")); return out; }
        for (String e : bad) {
            int i = e.indexOf(": ");
            String part = i > 0 ? e.substring(0, i) : e, why = i > 0 ? e.substring(i + 2) : "";
            out.add(Fact.failed("start-" + part.replaceAll("[^A-Za-z0-9.-]", "-"), "Core's part " + part + " did not join when Core started; Core runs without it until it starts again.")
                .evidence(why.length() > 300 ? why.substring(0, 300) : why));
        }
        out.add(Fact.draft("start", Fact.State.DEGRADED, (n - bad.size()) + " of " + n + " of Core's parts joined when Core started."));
        return out;
    }
}
