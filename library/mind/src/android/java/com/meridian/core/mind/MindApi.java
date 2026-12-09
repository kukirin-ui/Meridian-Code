package com.meridian.core.mind;

import android.content.Context;
import android.os.Bundle;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import meridian.kernel.json.Json;
import meridian.library.mind.Mind;

/**
 * Core's Mind behind the family's data provider: every method that starts with "mind." (JSON in "v", JSON answer in "v").
 * The Mind answers its own (put, query, outcome, stats, cards); each other part of Core's knowledge registers its methods
 * here from its own station (the episodes, the ledger, the proofs, the settings, the Reasoner), so this class knows none
 * of them. Writes from an app wait while Core's Survival Mode says so (gate). The old Core Mind.handle and coreCall.
 */
public final class MindApi {
    private MindApi() { }

    /** a method's answer from its JSON input; caller is the app Android named ("core" for Core's own) */
    public interface Method { Map<String, Object> call(Context ctx, Map<String, Object> in, String caller) throws Exception; }
    /** may this write go in now (Survival Mode); null yes, else why not */
    public interface Gate { String write(String method, String caller, int bytes); }
    /** the Trust Ledger (core/ledger registers it): one record per change of knowledge or trust */
    public interface Recorder { void record(String event, String actor, String subject, String decision, String reason); }
    private static volatile Recorder recorder;
    public static void recorder(Recorder r) { recorder = r; }
    /** the ledger as registered (a no-op until core/ledger is installed) */
    public static Recorder recorder() { Recorder r = recorder; return r != null ? r : (e, a, s, d, why) -> { }; }
    /** called after every write that changed knowledge (the mirror refreshes: library/mirror) */
    private static final java.util.List<Runnable> CHANGED = new java.util.concurrent.CopyOnWriteArrayList<>();
    public static void onChange(Runnable r) { CHANGED.add(r); }
    public static void changed() { for (Runnable r : CHANGED) try { r.run(); } catch (Throwable ignored) { } }
    static void record(String event, String actor, String subject, String decision, String reason) {
        Recorder r = recorder; if (r != null) r.record(event, actor, subject, decision, reason.length() > 300 ? reason.substring(0, 300) : reason);
    }

    private static final Map<String, Method> METHODS = new LinkedHashMap<>();
    private static volatile Gate gate;
    private static Mind mind;

    public static synchronized void add(String method, Method m) { METHODS.put(method, m); }
    public static void gate(Gate g) { gate = g; }

    private static String env;
    /** This phone, this Android, this Core: "sdk=37;dev=SM-S942B;core=118" (kernel/trust Env, Constitution C8) */
    public static String env(Context c) {
        if (env != null) return env;
        int core = 0;
        try { core = (int) c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode(); } catch (Throwable ignored) { }
        env = meridian.kernel.trust.Env.of(android.os.Build.VERSION.SDK_INT, android.os.Build.MODEL, core);
        return env;
    }

    /** the Mind on Core's database (created once) */
    public static synchronized Mind mind(Context ctx) {
        if (mind == null) mind = new Mind(AndroidDb.get(ctx), System::currentTimeMillis, () -> UUID.randomUUID().toString());
        return mind;
    }

    static {
        add("mind.put", (c, in, who) -> mind(c).put(in, who));
        add("mind.query", (c, in, who) -> mind(c).query(in));
        add("mind.outcome", (c, in, who) -> mind(c).outcome(in, who));
        add("mind.stats", (c, in, who) -> mind(c).stats());
    }

    @SuppressWarnings("unchecked")
    public static Bundle handle(Context ctx, String method, Bundle x, String caller) {
        Map<String, Object> r;
        try {
            if (caller == null) throw new IllegalArgumentException("only family apps can use Core's Mind");
            String raw = x == null || x.getString("v") == null ? "{}" : x.getString("v");
            Object in = Json.parse(raw);
            if (!(in instanceof Map)) throw new IllegalArgumentException("the input is a JSON object");
            Gate g = gate;
            String no = g == null || "core".equals(caller) ? null : g.write(method, caller, raw.length());
            if (no != null) throw new IllegalStateException(no);
            Method m; synchronized (MindApi.class) { m = METHODS.get(method); }
            if (m == null) throw new IllegalArgumentException("unknown Mind method " + method);
            synchronized (AndroidDb.LOCK) { r = m.call(ctx, (Map<String, Object>) in, caller); }
        } catch (Throwable e) {
            r = new LinkedHashMap<>(); r.put("ok", false); r.put("why", e.getMessage() == null ? e.toString() : e.getMessage());
        }
        Bundle out = new Bundle(); out.putString("v", Json.json(r));
        return out;
    }

    /** Core's own call: the same rules, caller "core" */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> core(Context ctx, String method, Map<String, Object> in) {
        Bundle x = new Bundle(); x.putString("v", Json.json(in));
        try { return (Map<String, Object>) Json.parse(handle(ctx, method, x, "core").getString("v")); } catch (Throwable e) { return new LinkedHashMap<>(); }
    }
}
