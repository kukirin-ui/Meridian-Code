package com.meridian.core.survival;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;

/**
 * Survival Mode for the Board: Core's state from what it can check (free storage, the mirror, the ledger's new records,
 * the database's last integrity check), with its reasons, and how its databases are stored. It runs the cheap checks
 * (Survival.publish, made to be called often); the deep ones stay with the rest window and Check now.
 */
public final class SurvivalProbe implements Probe {
    private final Context c;
    public SurvivalProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "care/survival"; }
    @Override public long maxAgeMs() { return 30_000L; }

    @Override public List<Fact.Draft> look() {
        List<Fact.Draft> out = new ArrayList<>();
        Map<String, Object> o = Survival.publish(c);
        if (o.isEmpty()) { out.add(Fact.draft("state", Fact.State.UNKNOWN, "Survival Mode could not look just now.")); return out; }
        String st = String.valueOf(o.get("state")), why = o.get("reasons") instanceof List ? String.join("; ", strings((List<?>) o.get("reasons"))) : "";
        switch (st) {
            case "ONLINE": out.add(Fact.ok("state", "Core is ONLINE: knowledge, fixes and the ledger take writes.")); break;
            case "DEGRADED": out.add(Fact.draft("state", Fact.State.DEGRADED, "Core is DEGRADED: it works, but something it checks is not right.").evidence(why)); break;
            case "STORAGE_CRITICAL": out.add(Fact.failed("state", "The phone is almost full: Core takes only small writes and makes room in its own stores.").evidence(why).repair("Free some storage on the phone.").needsYou()); break;
            default: out.add(Fact.failed("state", "Core is in RECOVERY: writes wait until its checks pass again.").evidence(why).repair("Core's page › Check now runs the deep checks."));
        }
        double free = num(o.get("free")), total = num(o.get("total"));
        if (total > 0) out.add(Fact.ok("storage", Math.round(free / 1e9) + " GB free of " + Math.round(total / 1e9) + " GB.").have(String.valueOf((long) free)));
        out.add(Fact.ok("databases", "Core's knowledge is stored as " + o.get("databases") + ".").evidence("waits: " + o.get("knowledgeWaits")));
        return out;
    }

    private static List<String> strings(List<?> l) { List<String> s = new ArrayList<>(); for (Object x : l) s.add(String.valueOf(x)); return s; }
    private static double num(Object o) { return o instanceof Number ? ((Number) o).doubleValue() : 0; }
}
