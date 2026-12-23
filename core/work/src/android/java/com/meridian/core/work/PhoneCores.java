package com.meridian.core.work;

import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.function.Function;

import meridian.engine.residency.Turbo;
import meridian.kernel.rust.RustCore;
import meridian.library.mind.BuildCard;

/**
 * The phone's cores for whoever in Core has to choose some: which ones are the big ones (the Governor hands them out) and
 * which ones a model is fastest on (Turbo). The answer is the optimizer's (native/tune, op start); this only reads each
 * core's highest clock, which never changes, and what was measured here for the model.
 */
public final class PhoneCores {
    private PhoneCores() { }

    /** the fastest card of a model on this phone's GPU, set by CoreApp (engine/proven-settings); null: never measured */
    public static volatile Function<String, BuildCard> measured;

    private static volatile JSONArray clocks;
    private static volatile int big;

    private static JSONArray clocks() {
        JSONArray c = clocks;
        if (c != null) return c;
        c = new JSONArray();
        int n = Runtime.getRuntime().availableProcessors();
        for (int i = 0; i < Math.max(n, 16); i++) {
            File f = new File("/sys/devices/system/cpu/cpu" + i + "/cpufreq/cpuinfo_max_freq");
            if (!f.canRead()) continue;
            try { c.put(new JSONObject().put("id", i).put("max", Long.parseLong(new String(Files.readAllBytes(f.toPath()), StandardCharsets.US_ASCII).trim()))); }
            catch (Exception e) { Log.w("core.work", "core " + i + "'s clock was not read", e); }
        }
        if (c.length() > 0) clocks = c;
        return c;
    }

    private static JSONObject ask(JSONObject q) throws Exception {
        return new JSONObject(RustCore.call("tune", q.put("op", "start").put("phone", new JSONObject().put("cpus", clocks())).toString()));
    }

    /** how many big cores this phone has; 40 % of its cores when their clocks cannot be read */
    public static int big() {
        if (big > 0) return big;
        try {
            int n = ask(new JSONObject()).getInt("big");
            if (n > 0) { big = n; return n; }
        } catch (Exception e) { Log.w("core.work", "the big cores were not told apart", e); }
        return Math.max(2, Math.round(Runtime.getRuntime().availableProcessors() * 0.4f));
    }

    /** the threads and cores this model is fastest with on this phone's GPU; null when nothing about the cores is known */
    static Turbo.Cores forModel(String model) {
        try {
            String soc = Build.VERSION.SDK_INT >= 31 ? Build.SOC_MODEL : "";
            JSONObject q = new JSONObject().put("chip", soc + " " + Build.HARDWARE + " " + Build.BOARD);
            Function<String, BuildCard> m = measured;
            BuildCard card = m == null ? null : m.apply(model);
            if (card != null) q.put("known", new JSONArray().put(new JSONObject().put("set", new JSONObject().put("threads", card.threads).put("cores", card.cores))));
            JSONObject r = ask(q);
            return r.getString("cores").isEmpty() ? null : new Turbo.Cores(r.getInt("threads"), r.getString("cores"), r.getString("from"));
        } catch (Exception e) { Log.w("core.work", "the optimizer did not answer for " + model, e); return null; }
    }
}
