package com.meridian.core.mind;

import android.content.Context;
import android.os.Bundle;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import meridian.kernel.json.Json;
import meridian.library.mind.Mind;
import meridian.library.mind.Split;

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
    public interface Gate {
        String write(String method, String caller, int bytes);
        /** Survival Mode STORAGE_CRITICAL: the stores make room (the fix library's least seen cards) */
        default boolean storageCritical() { return false; }
    }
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
    private static final java.util.Set<String> WRITE_METHODS = new java.util.HashSet<>();
    private static volatile Gate gate;
    private static Mind mind;

    /** Register a read-only method. It is not blocked by Survival Mode. */
    public static synchronized void add(String method, Method m) { METHODS.put(method, m); WRITES.remove(method); WRITE_METHODS.remove(method); }
    /** Register a non-database write (for example shared preferences); Survival still gates it. */
    public static synchronized void addWrite(String method, Method m) { METHODS.put(method, m); WRITES.remove(method); WRITE_METHODS.add(method); }
    /** a method that reads and then changes: it runs with that database's writer held (the lowest of the databases it
     *  writes, in Split's lock order), so two calls never interleave; every other method reads on the readers, unblocked */
    public static synchronized void add(String method, String writes, Method m) { Split.rank(writes); METHODS.put(method, m); WRITES.put(method, writes); WRITE_METHODS.add(method); }
    private static final Map<String, String> WRITES = new LinkedHashMap<>();
    static synchronized boolean writeRequired(String method) { return WRITE_METHODS.contains(method); }

    /** another store's part of mind.query (the fix library's fixes and lessons, the learned cards): hits shaped like the
     *  Mind's {id, kind, title, text, trust, url?, score, why}; kinds null means every kind */
    public interface Search { List<Map<String, Object>> search(Context ctx, String q, int limit, java.util.Set<String> kinds); }
    private static final List<Search> SEARCH = new java.util.concurrent.CopyOnWriteArrayList<>();
    public static void addSearch(Search s) { SEARCH.add(s); }

    /** the one search over everything Core knows: the Mind's documents and cards, and every registered store, by score */
    @SuppressWarnings("unchecked")
    static Map<String, Object> query(Context c, Map<String, Object> in) {
        Map<String, Object> r = mind(c).query(in);
        if (SEARCH.isEmpty()) return r;
        List<Map<String, Object>> hits = new ArrayList<>((List<Map<String, Object>>) r.get("hits"));
        int limit = (int) Math.max(1, Math.min(Mind.MAX_LIMIT, in.get("limit") instanceof Number ? ((Number) in.get("limit")).doubleValue() : 10));
        java.util.Set<String> kinds = null;
        if (in.get("kinds") instanceof List) { kinds = new java.util.HashSet<>(); for (Object k : (List<Object>) in.get("kinds")) kinds.add(String.valueOf(k)); }
        String q = in.get("q") instanceof String ? (String) in.get("q") : "";
        for (Search s : SEARCH) try { hits.addAll(s.search(c, q, limit, kinds)); } catch (Throwable ignored) { }
        hits.sort((a, b) -> Double.compare(((Number) b.get("score")).doubleValue(), ((Number) a.get("score")).doubleValue()));
        while (hits.size() > limit) hits.remove(hits.size() - 1);
        r.put("hits", hits);
        return r;
    }
    public static void gate(Gate g) { gate = g; }
    /** may an app's write go in now: null yes, else why not (Core's own writes always) */
    public static String writeGate(String method, String caller, int bytes) { Gate g = gate; return g == null || "core".equals(caller) ? null : g.write(method, caller, bytes); }
    public static int utf8Length(String text) { return text == null ? 0 : text.getBytes(StandardCharsets.UTF_8).length; }
    public static boolean storageCritical() { Gate g = gate; return g != null && g.storageCritical(); }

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
        if (mind == null) {
            final Context app = ctx.getApplicationContext();
            mind = new Mind(AndroidDb.get(ctx, Split.KNOWLEDGE), System::currentTimeMillis, () -> UUID.randomUUID().toString())
                .here(() -> env(app)).ledger(MindApi::record);
        }
        return mind;
    }

    static final java.util.Random RND = new java.util.Random();

    static {
        add("mind.put", Split.KNOWLEDGE, (c, in, who) -> mind(c).put(in, who));
        add("mind.query", (c, in, who) -> query(c, in));
        add("mind.outcome", Split.KNOWLEDGE, (c, in, who) -> mind(c).outcome(in, who));
        add("mind.rank", (c, in, who) -> mind(c).rank(in, who, RND));
        add("mind.stats", (c, in, who) -> mind(c).stats());
        add("mind.cards", (c, in, who) -> mind(c).family(in));
    }

    @SuppressWarnings("unchecked")
    public static Bundle handle(Context ctx, String method, Bundle x, String caller) {
        Map<String, Object> r;
        try {
            if (caller == null) throw new IllegalArgumentException("only family apps can use Core's Mind");
            String raw = x == null || x.getString("v") == null ? "{}" : x.getString("v");
            Object in = Json.parse(raw);
            if (!(in instanceof Map)) throw new IllegalArgumentException("the input is a JSON object");
            Method m; String writes; boolean isWrite;
            synchronized (MindApi.class) { m = METHODS.get(method); writes = WRITES.get(method); isWrite = writeRequired(method); }
            if (m == null) throw new IllegalArgumentException("unknown Mind method " + method);
            final Map<String, Object> input = (Map<String, Object>) in; final Method mm = m;
            if (writes == null) {
                if (isWrite) {
                    String no = writeGate(method, caller, utf8Length(raw));
                    if (no != null) throw new IllegalStateException(no);
                }
                r = mm.call(ctx, input, caller);
            } else {
                r = AndroidDb.get(ctx, writes).write(() -> {
                    if (isWrite) {
                        String no = writeGate(method, caller, utf8Length(raw));
                        if (no != null) throw new IllegalStateException(no);
                    }
                    return mm.call(ctx, input, caller);
                });
            }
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
