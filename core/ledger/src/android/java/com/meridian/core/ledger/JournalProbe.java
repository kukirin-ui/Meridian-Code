package com.meridian.core.ledger;

import android.content.Context;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.core.ledger.Journal;

/** The Journal's look for the Board: its database opens and answers, how big it is, and how often things failed in this build. */
public final class JournalProbe implements Probe {
    private final Context c;
    public JournalProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "core/ledger"; }
    @Override public long maxAgeMs() { return 60_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        Map<String, Object> n = CoreJournal.journal(c).counts();
        long lines = 0, failed = 0;
        for (Map.Entry<String, Object> e : n.entrySet()) {
            Map<?, ?> v = (Map<?, ?>) e.getValue();
            lines += ((Number) v.get("lines")).longValue();
            if (e.getKey().equals(Journal.FAILURE + ".thisBuild")) failed = ((Number) v.get("times")).longValue();
        }
        File f = c.getDatabasePath("meridian-journal.db");
        out.add(Fact.ok("store", "The Journal is written and read.").have(lines + " lines, " + (f.length() / 1024) + " KB").evidence("meridian-journal.db answers"));
        out.add(Fact.ok("failures", failed == 0 ? "Nothing has failed in this build." : "Things failed " + failed + " times in this build; the Flight recorder lists them.")
            .have(String.valueOf(failed)).evidence("journal failures of this build"));
        return out;
    }
}
