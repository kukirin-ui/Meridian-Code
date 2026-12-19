package com.meridian.core.fixer;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/**
 * The Fixer's look for the Board: whether Core's engine answers the apps, whether the Rust core (structural search,
 * learned rules) is on this phone, the model record, and what the engine has done since Core started. It reads what
 * is there; it starts nothing.
 */
public final class FixerProbe implements Probe {
    public FixerProbe(Context c) { }

    @Override public String owner() { return "core/fixer"; }
    @Override public long maxAgeMs() { return 15_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        if (!FixerEngine.installed()) { out.add(Fact.missing("engine", "Core's Fixer engine is not installed; each app fixes code with its own copy.").evidence("FixerEngine.install did not run")); return out; }
        out.add(Fact.ok("engine", "Core's Fixer engine answers every app (Parallel, Chat, the Lab).")
            .evidence(FixerEngine.asked() + " questions since Core started, " + FixerEngine.ruleOffers() + " rewrites from learned rules offered"));
        String rust = FixerEngine.rustProblem();
        if (rust == null) out.add(Fact.ok("rust", "Structural search and rules learned from proven fixes run in Meridian's Rust core."));
        else out.add(Fact.draft("rust", Fact.State.DEGRADED, "Meridian's Rust core does not answer, so Core's Fixer works without learned rules and structural search; the apps use their own copies.").evidence(rust).repair("Update Meridian Core: its build carries the Rust core."));
        String rec = CoreModelRecord.problem();
        if (rec == null) out.add(Fact.ok("model-record", "The record of how each model did on fixes is kept once, for every app.").evidence(CoreModelRecord.size() + " model lines"));
        else out.add(Fact.draft("model-record", Fact.State.DEGRADED, "The model record is not kept: " + rec + ". Fixes still run; models are tried in the usual order.").evidence(rec));
        String last = FixerEngine.lastFailure();
        if (last != null) out.add(Fact.draft("last-failure", Fact.State.DEGRADED, "The Fixer's engine failed on a question; the app used its own copy for it.").evidence(last));
        return out;
    }
}
