package com.meridian.core.proven;

import android.content.Context;
import android.os.Bundle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.engine.proven.Proven;
import meridian.kernel.json.Json;

/**
 * proven.* : every app asks Core for a port's best measured settings (engine/proven-settings Proven.best over the Mind's
 * build cards: only runs the serving path measured, observed or better, fastest writing first, then reading, then the
 * least RAM). Read only.
 *   proven.best {port, n (1..10, default 3)} -> {ok, port, best: [{id, model, build, ctx, threads, cores, ngl, args, tg, pp, rssMb, trust, device}]}
 */
public final class ProvenApi {
    private ProvenApi() { }

    public static void install(Context app) {
        final Context a = app.getApplicationContext();
        com.meridian.core.data.FamilyDataProvider.extend("proven.", (ctx, method, x, caller) -> {
            Bundle out = new Bundle();
            out.putString("v", answer(a, method, x == null ? null : x.getString("v")));
            return out;
        });
    }

    @SuppressWarnings("unchecked")
    static String answer(Context a, String method, String json) {
        Map<String, Object> o = new LinkedHashMap<>();
        try {
            if (!"proven.best".equals(method)) { o.put("ok", false); o.put("why", "unknown method " + method); return Json.json(o); }
            Object in = Json.parse(json == null || json.isEmpty() ? "{}" : json);
            Map<String, Object> q = in instanceof Map ? (Map<String, Object>) in : new LinkedHashMap<>();
            String port = String.valueOf(q.getOrDefault("port", "")).replaceAll("[^0-9]", "");
            if (port.isEmpty()) { o.put("ok", false); o.put("why", "which port?"); return Json.json(o); }
            int n = q.get("n") instanceof Number ? Math.max(1, Math.min(10, ((Number) q.get("n")).intValue())) : 3;
            List<Object> best = new ArrayList<>();
            for (Proven.Ranked r : Proven.best(com.meridian.core.mind.MindApi.mind(a), port, n)) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", r.id); m.put("model", r.card.model); m.put("build", r.card.build); m.put("ctx", r.card.ctx); m.put("threads", r.card.threads);
                m.put("cores", r.card.cores); m.put("ngl", r.card.ngl); m.put("args", r.card.args); m.put("tg", r.card.tgTps); m.put("pp", r.card.ppTps);
                m.put("rssMb", r.card.rssMb); m.put("trust", r.trust.name().toLowerCase(java.util.Locale.ROOT)); m.put("device", r.card.device);
                best.add(m);
            }
            o.put("ok", true); o.put("port", port); o.put("best", best);
        } catch (Throwable t) { o.clear(); o.put("ok", false); o.put("why", "the measured settings could not be read (" + t.getClass().getSimpleName() + ")"); }
        return Json.json(o);
    }
}
