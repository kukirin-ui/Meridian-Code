// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/Health.java, whole file (lines 1-76)
package com.meridian.core.mind;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.StatFs;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * 3.0.00: Survival Mode. Core's state from what it can check (Kernel.Health): ONLINE, DEGRADED, STORAGE_CRITICAL, RECOVERY.
 * Published on tlm.health with its reasons and the Constitution's version, hash and suspension, so every app knows what
 * still works. The Mind and the fix library ask current() before they accept a write.
 *
 * Checks, cheapest first: free storage (every publish), the mirror's last write (every publish), the ledger's new records
 * (incremental, every publish), the database's integrity (PRAGMA quick_check) and the whole ledger chain (the Caretaker's
 * rest window, or Check now on Core's page).
 */
public final class Health {
    private Health() { }

    private static volatile Kernel.State state = Kernel.State.ONLINE;
    static volatile boolean mirrorOk = true;
    static final String STORE = "meridian-health";

    public static Kernel.State current() { return state; }

    /** Cheap checks and publish. Safe to call often. */
    public static JSONObject publish(Context c) {
        try {
            SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
            boolean dbOk = sp.getBoolean("dbOk", true);
            boolean ledgerOk = true;
            try { ledgerOk = Mind.verifyNew(c); } catch (Throwable t) { ledgerOk = false; }
            long free = 0, total = 0;
            try { StatFs fs = new StatFs(c.getFilesDir().getAbsolutePath()); free = fs.getAvailableBytes(); total = fs.getTotalBytes(); } catch (Throwable t) { }
            List<String> reasons = new ArrayList<>();
            Kernel.State s = Kernel.Health.state(dbOk, ledgerOk, mirrorOk, free, total, reasons);
            if (s != state) {
                try { synchronized (Mind.class) { Mind.db(c); Mind.ledger("health.state", "core", "Survival Mode", state.name() + "->" + s.name(), String.join("; ", reasons)); } } catch (Throwable ignored) { }
            }
            state = s;
            JSONObject o = new JSONObject().put("state", s.name()).put("reasons", new JSONArray(reasons)).put("at", System.currentTimeMillis())
                .put("free", free).put("total", total)
                .put("checked", sp.getLong("checkedAt", 0))
                .put("constitution", new JSONObject().put("version", Constitution.version(c)).put("hash", Constitution.hash(c)).put("suspended", Constitution.suspended(c)));
            FamilyDataProvider.publish(c, "tlm.health", o.toString());
            return o;
        } catch (Throwable t) { return new JSONObject(); }
    }

    /** The deep checks: database integrity and the whole ledger chain. Seconds on a large library: the Caretaker's rest window. */
    public static JSONObject deepCheck(Context c) {
        boolean dbOk; String why = "";
        try {
            List<JSONObject> r = Mind.sql(c, "PRAGMA quick_check", null, "r");
            dbOk = !r.isEmpty() && "ok".equalsIgnoreCase(r.get(0).optString("r"));
            if (!dbOk && !r.isEmpty()) why = r.get(0).optString("r");
        } catch (Throwable t) { dbOk = false; why = String.valueOf(t.getMessage()); }
        boolean ledgerOk;
        try { synchronized (Mind.class) { Mind.db(c); ledgerOk = Mind.verify().getBoolean("ok"); } } catch (Throwable t) { ledgerOk = false; }
        c.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putBoolean("dbOk", dbOk).putBoolean("ledgerOk", ledgerOk)
            .putLong("checkedAt", System.currentTimeMillis()).putString("why", why).apply();
        Mind.resetVerified(ledgerOk);
        /* 3.0.32 the pulse */
        Beat.mark(c, "core.deepcheck", dbOk && ledgerOk, 0, "database " + (dbOk ? "ok" : "damaged") + ", Trust Ledger " + (ledgerOk ? "verified" : "broken"),
            dbOk && ledgerOk ? null : (!dbOk ? "the knowledge database: " + why : "the Trust Ledger's chain does not verify"));
        return publish(c);
    }
}
