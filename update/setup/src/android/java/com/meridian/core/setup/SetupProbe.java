package com.meridian.core.setup;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.update.setup.Inventory;
import meridian.update.setup.SetupLook;

/**
 * Setup's look for the Board: Termux, Termux:API and Core's permission as Android shows them now, and the newest
 * inventory Termux gave (with its age). It never runs a Termux job itself: the check runs on the owner's tap or setup's
 * own run, and pokes the Board when it has a new inventory.
 */
public final class SetupProbe implements Probe {
    private final Context c;
    public SetupProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "update/setup"; }
    @Override public long maxAgeMs() { return 15_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>(SetupLook.apps(MeridianSetup.has(c, "com.termux"), MeridianSetup.has(c, "com.termux.api"),
            MeridianSetup.permitted(c), MeridianSetup.externalApps(c)));
        Inventory inv = MeridianSetup.last;
        List<String[]> rows = null;
        if (inv != null) {
            rows = new ArrayList<>();
            for (Inventory.Step s : inv.steps(Inventory.plain(MeridianSetup.resource(c, "packages.json")))) {
                if ("termux:api".equals(s.id)) continue;   /* Android's own look above says it, seen now */
                rows.add(new String[] { s.id, s.state, s.words });
            }
        }
        out.addAll(SetupLook.inventory(rows, MeridianSetup.lastAt, System.currentTimeMillis()));
        return out;
    }
}
