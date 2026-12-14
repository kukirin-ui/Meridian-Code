package com.meridian.core.survival;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.StatFs;


import com.meridian.core.constitution.ConstitutionApi;
import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.ledger.LedgerApi;
import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;
import com.meridian.core.mirror.MirrorApi;
import com.meridian.core.pulse.Beats;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.health.Health;
import meridian.kernel.health.State;
import meridian.kernel.json.Json;
import meridian.kernel.tasks.Tasks;

/**
 * Survival Mode on the phone: Core's state from what it can check (kernel/health), published on tlm.health with its reasons
 * and the Constitution's version, hash and suspension, so every app knows what still works. It is the Mind's write gate
 * (MindApi.gate): an app's write waits in RECOVERY, only small ones go in while storage is critical, and then the stores make
 * room (MindApi.storageCritical).
 *
 * Checks, cheapest first: free storage, the mirror's last write and the ledger's new records (every publish); the
 * database's integrity (PRAGMA quick_check) and the whole ledger chain (deepCheck: the rest window, or Check now on Core's
 * page). The old Core Health.
 */
public final class Survival {
    private Survival() { }

    static final String STORE = "meridian-health";
    private static volatile State state = State.ONLINE;

    public static State current() { return state; }

    public static void install(final Context app) {
        MindApi.gate(new MindApi.Gate() {
            @Override public String write(String method, String caller, int bytes) {
                State s = state;
                return Health.writeAllowed(s, bytes) ? null : "Survival Mode " + s.name() + ": Core is not taking this write now";
            }
            @Override public boolean storageCritical() { return state == State.STORAGE_CRITICAL; }
        });
        MirrorApi.after(() -> publish(app));
    }

    /** cheap checks and publish; safe to call often */
    public static Map<String, Object> publish(Context c) {
        try {
            SharedPreferences sp = c.getSharedPreferences(STORE, Context.MODE_PRIVATE);
            boolean dbOk = sp.getBoolean("dbOk", true), ledgerOk;
            try { ledgerOk = LedgerApi.get(c).verifyNew(); } catch (Throwable t) { ledgerOk = false; }
            long free = 0, total = 0;
            try { StatFs fs = new StatFs(c.getFilesDir().getAbsolutePath()); free = fs.getAvailableBytes(); total = fs.getTotalBytes(); } catch (Throwable t) { android.util.Log.w("care.survival", "free space was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
            List<String> reasons = new ArrayList<>();
            State s = Health.state(dbOk, ledgerOk, MirrorApi.ok(), free, total, reasons);
            if (s != state) MindApi.recorder().record("health.state", "core", "Survival Mode", state.name() + "->" + s.name(), String.join("; ", reasons));
            state = s;
            Map<String, Object> con = new LinkedHashMap<>();
            con.put("version", (double) ConstitutionApi.get(c).version()); con.put("hash", ConstitutionApi.get(c).hash()); con.put("suspended", ConstitutionApi.suspended(c));
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("state", s.name()); o.put("reasons", new ArrayList<Object>(reasons)); o.put("at", (double) System.currentTimeMillis());
            o.put("free", (double) free); o.put("total", (double) total); o.put("checked", (double) sp.getLong("checkedAt", 0)); o.put("constitution", con);
            o.put("databases", databases());
            o.put("knowledgeWaits", waits());
            o.put("tasks", Tasks.stats());   /* Core's thread pools: busy, peak, line, refused (kernel/tasks) */
            FamilyDataProvider.publish(c, "tlm.health", Json.json(o));
            return o;
        } catch (Throwable t) { return new LinkedHashMap<>(); }
    }

    /** how Core's knowledge is stored: four databases (library/mind Split), or still the old single file and why */
    static String databases() {
        String st = AndroidDb.split();
        if (st.startsWith("legacy")) return "one old file (" + st.substring(Math.min(st.length(), 8)).trim() + "): the four databases are not in use yet";
        return "four databases (learning, fixes, knowledge, ledger), each 1 writer + " + AndroidDb.readers() + " readers" + ("fresh".equals(st) ? ", started new" : "");
    }

    /** the waits for Core's databases since Core started: slow ones are over 50 ms (kernel/db Pool) */
    static String waits() {
        StringBuilder b = new StringBuilder(); long slow = 0, longest = 0, calls = 0;
        for (Map<String, Object> w : AndroidDb.waits()) {
            long sl = ((Number) w.get("slow")).longValue(), lo = ((Number) w.get("longestMs")).longValue();
            slow += sl; longest = Math.max(longest, lo); calls += ((Number) w.get("calls")).longValue();
            if (sl > 0) b.append(b.length() == 0 ? "" : ", ").append(w.get("name")).append(' ').append(sl).append(" slow (longest ").append(lo).append(" ms)");
        }
        return slow == 0 ? "none over 50 ms in " + calls + " calls" : slow + " of " + calls + " calls waited over 50 ms: " + b;
    }

    /** the deep checks: database integrity and the whole ledger chain (seconds on a large library) */
    public static Map<String, Object> deepCheck(Context c) {
        boolean dbOk; String why = "";
        try {
            /* each of the four databases (library/mind Split), on a reader: nothing waits for the check */
            dbOk = true;
            for (Map.Entry<String, AndroidDb> e : AndroidDb.all(c).entrySet()) {
                List<Map<String, Object>> r = e.getValue().rows("PRAGMA quick_check");
                Object v = r.isEmpty() ? null : r.get(0).values().iterator().next();
                if (!"ok".equalsIgnoreCase(String.valueOf(v))) { dbOk = false; why += (why.isEmpty() ? "" : "; ") + e.getKey() + ": " + v; }
            }
        } catch (Throwable t) { dbOk = false; why = String.valueOf(t.getMessage()); }
        boolean ledgerOk;
        try { ledgerOk = LedgerApi.get(c).verify().ok; } catch (Throwable t) { ledgerOk = false; }
        c.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putBoolean("dbOk", dbOk).putBoolean("ledgerOk", ledgerOk)
            .putLong("checkedAt", System.currentTimeMillis()).putString("why", why).apply();
        Beats.mark(c, "core.deepcheck", dbOk && ledgerOk, 0, "database " + (dbOk ? "ok" : "damaged") + ", Trust Ledger " + (ledgerOk ? "verified" : "broken"),
            dbOk && ledgerOk ? null : (!dbOk ? "the knowledge database: " + why : "the Trust Ledger's chain does not verify"));
        return publish(c);
    }
}
