package com.meridian.core.google;

import android.content.Context;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.core.google.GoogleRules;

/** Google's door on the Board: whether the owner's rules can be read. Rules that cannot be read count as Ask me, and that is said. */
public final class GoogleProbe implements Probe {
    private final Context c;
    public GoogleProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "core/google"; }
    @Override public long maxAgeMs() { return 60_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        String kept = GoogleDoor.kept(c); Map<String, String> r = GoogleRules.read(kept);
        int off = 0; for (String[] s : GoogleRules.SERVICES) if (GoogleRules.OFF.equals(GoogleRules.ruleOf(r, s[0]))) off++;
        if (kept != null && r.isEmpty() && kept.trim().length() > 2) out.add(Fact.failed("rules", "What Google may do could not be read. GleGoo asks about everything until a rule is set again in Core, Apps, GleGoo.").needsYou());
        else out.add(Fact.ok("rules", GoogleRules.SERVICES.length - off + " of Google's services may be asked, " + off + " are off" + (GoogleDoor.online(c) ? "" : "; offline by the owner's choice, nothing goes out")));
        return out;
    }
}
