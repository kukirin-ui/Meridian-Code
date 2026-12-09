package com.meridian.core.ledger;

import android.content.Context;

import com.meridian.core.mind.AndroidDb;
import com.meridian.core.mind.MindApi;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import meridian.core.ledger.DbRows;
import meridian.core.ledger.Ledger;

/**
 * The Trust Ledger in Core: on the Mind's database (DbRows), started once with Core, every knowledge and trust change the
 * Mind makes recorded (MindApi.recorder), and the family's mind.trust: {ok, verify, recent}. The old Core Mind's ledger part.
 */
public final class LedgerApi {
    private LedgerApi() { }
    private static Ledger ledger;

    public static synchronized Ledger get(Context c) {
        if (ledger == null) {
            ledger = new Ledger(new DbRows(AndroidDb.get(c)), System::currentTimeMillis, () -> UUID.randomUUID().toString());
            synchronized (AndroidDb.LOCK) { ledger.start(); }
        }
        return ledger;
    }

    /** one record from Core itself */
    public static void core(Context c, String event, String subject, String decision, String reason) {
        synchronized (AndroidDb.LOCK) { get(c).append(event, "core", subject, decision, reason); }
    }

    public static void install(final Context app) {
        MindApi.recorder((event, actor, subject, decision, reason) -> get(app).append(event, actor, subject, decision, reason));
        MindApi.add("mind.trust", (c, in, who) -> {
            int limit = in.get("limit") instanceof Number ? ((Number) in.get("limit")).intValue() : 20;
            Ledger l = get(c);
            Ledger.Verdict v = l.verify();
            Map<String, Object> ver = new LinkedHashMap<>();
            ver.put("ok", v.ok); ver.put("checked", (double) v.checked); ver.put("head", v.head); ver.put("failed", v.failed); ver.put("shortened", (double) v.shortened);
            List<Object> recent = new ArrayList<>();
            for (Ledger.Record r : l.recent(Math.max(1, Math.min(100, limit)))) {
                Map<String, Object> o = new LinkedHashMap<>();
                o.put("at", (double) r.at); o.put("event", r.event); o.put("actor", r.actor); o.put("subject", r.subject); o.put("decision", r.decision); o.put("reason", r.reason); o.put("digest", r.digest);
                recent.add(o);
            }
            Map<String, Object> out = new LinkedHashMap<>(); out.put("ok", true); out.put("verify", ver); out.put("recent", recent);
            return out;
        });
    }
}
