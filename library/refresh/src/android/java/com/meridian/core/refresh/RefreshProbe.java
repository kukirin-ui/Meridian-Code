package com.meridian.core.refresh;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import meridian.checks.pulse.Fact;
import meridian.checks.pulse.Probe;
import meridian.library.refresh.RefreshCards;
import meridian.library.refresh.RefreshLook;

/**
 * Refresh's look for the Board: what Aurora can know. The cards this Core carries are counted once per process (the APK
 * does not change while it runs); what reached the Mind is what the last refresh kept, and for which version.
 */
public final class RefreshProbe implements Probe {
    private final Context c;
    private static volatile int[] shipped;
    public RefreshProbe(Context c) { this.c = c.getApplicationContext(); }

    @Override public String owner() { return "library/refresh"; }
    @Override public long maxAgeMs() { return 60_000L; }

    static int[] shipped() {
        int[] s = shipped;
        if (s == null) {
            List<RefreshCards.Card> man = RefreshCards.manual(RefreshCards.manualDoc());
            s = new int[] { man.size(), RefreshCards.cards(RefreshCards.history(), 3).size() };
            shipped = s;
        }
        return s;
    }

    @Override public List<Fact.Draft> look() throws Exception {
        int[] s = shipped();
        SharedPreferences sp = c.getSharedPreferences(Refresh.STORE, Context.MODE_PRIVATE);
        Set<String> ids = new HashSet<>(sp.getStringSet("ids", new HashSet<>()));
        int man = 0, rel = 0;
        for (String id : ids) { if (id.startsWith(RefreshCards.MANUAL)) man++; else rel++; }
        long code = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode();
        return RefreshLook.look(s[0], s[1], man, rel, sp.getLong("code", -2), code, Refresh.running);
    }
}
