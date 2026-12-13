package com.meridian.core.constitution;

import android.content.Context;
import android.content.SharedPreferences;

import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import meridian.core.constitution.Constitution;
import meridian.core.constitution.ProofStore;

/**
 * The Constitution in Core: read from Core's own APK (assets/constitution.json, the station's conf/constitution.json),
 * the owner's Suspend autonomy switch (C5) kept by Core, and mind.proof / mind.verify on the Mind's database. Every refusal
 * and every permitted or verified action is a Trust Ledger record naming the rule. The old Core Constitution and the
 * Mind's proof part.
 */
public final class ConstitutionApi {
    private ConstitutionApi() { }
    private static Constitution c;
    private static ProofStore proofs;
    static final String STORE = "meridian-constitution";
    /** called when the switch moves (care/health publishes Core's health again) */
    private static volatile Runnable onSuspend;
    public static void onSuspend(Runnable r) { onSuspend = r; }

    public static synchronized Constitution get(Context ctx) {
        if (c == null) {
            String text = null;
            try (InputStream in = ctx.getAssets().open("constitution.json")) {
                ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                text = new String(b.toByteArray(), StandardCharsets.UTF_8);
            } catch (Throwable ignored) { /* no file in this build: the rules still hold in code */ }
            c = new Constitution(text);
        }
        return c;
    }

    private static SharedPreferences prefs(Context ctx) { return ctx.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    public static boolean suspended(Context ctx) { return prefs(ctx).getBoolean("suspended", false); }

    /** Rule C5: the owner suspends or resumes all autonomous activity. */
    public static void suspend(Context ctx, boolean on) {
        prefs(ctx).edit().putBoolean("suspended", on).apply();
        MindApi.recorder().record("constitution.C5", "owner", "autonomy", on ? "suspended" : "resumed", "by the owner on Core's page");
        Runnable r = onSuspend; if (r != null) r.run();
    }

    /** The gate for Core's own code: null = permitted, else why (already recorded). */
    public static String permit(Context ctx, String actor, String action, Map<String, Object> proof) {
        Constitution.Verdict v = get(ctx).permit(suspended(ctx), action, proof);
        if (!v.permitted()) MindApi.recorder().record("constitution." + v.rule, actor, action, "refused", v.why);
        return v.why;
    }

    static synchronized ProofStore proofs(Context ctx) {
        if (proofs == null) proofs = new ProofStore(AndroidDb.get(ctx, Split.LEDGER), System::currentTimeMillis, () -> UUID.randomUUID().toString());
        return proofs;
    }

    public static void install(final Context app) {
        MindApi.add("mind.proof", Split.LEDGER, (ctx, in, who) -> {
            Map<String, Object> r = proofs(app).propose(get(app), suspended(app), who, in, MindApi.env(app));
            String action = String.valueOf(r.remove("action")), intent = String.valueOf(r.remove("intent"));
            if (r.get("rule") != null) MindApi.recorder().record("constitution." + r.get("rule"), who, action, "refused", String.valueOf(r.get("why")));
            else MindApi.recorder().record("proof.permit", who, action, "permitted", r.get("id") + ": " + intent);
            return r;
        });
        MindApi.add("mind.verify", Split.KNOWLEDGE, (ctx, in, who) -> {
            Map<String, Object> r = proofs(app).verify(who, in);
            boolean ok = Boolean.TRUE.equals(r.get("verified"));
            String action = String.valueOf(r.remove("action")), result = String.valueOf(r.remove("result"));
            MindApi.recorder().record("proof.verify", who, action, ok ? "verified" : "failed", r.get("id") + ": " + result);
            double mean = MindApi.mind(app).updateArm(who + ":proof:" + action + "|" + MindApi.env(app), ok ? 1 : 0);
            r.put("mean", Math.round(mean * 1000) / 1000.0);
            MindApi.changed();
            return r;
        });
    }
}
