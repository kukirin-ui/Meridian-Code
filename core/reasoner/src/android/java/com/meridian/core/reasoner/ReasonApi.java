package com.meridian.core.reasoner;

import android.content.Context;

import com.meridian.core.mind.MindApi;
import com.meridian.core.settings.SettingsApi;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import meridian.core.reasoner.Adapter;

/** mind.reason in Core: the Reasoner (Adapter) with this phone's arms, the trusted analogs Core's search finds for the text,
 *  and Core's helper switch (core/settings); a verdict's outcomes go into the Mind as Core's. */
public final class ReasonApi {
    private ReasonApi() { }

    @SuppressWarnings("unchecked")
    public static void install(final Context app) {
        MindApi.add("mind.reason", (c, in, who) -> {
            String op = in.get("op") instanceof String ? (String) in.get("op") : "solve";
            if ("learn".equals(op)) {
                for (Map<String, Object> o : Adapter.learn(in)) MindApi.mind(app).outcome(o, "core");
                MindApi.changed();
                Map<String, Object> r = new LinkedHashMap<>(); r.put("ok", true); return r;
            }
            if (!"solve".equals(op)) throw new IllegalArgumentException("op is solve or learn");
            String text = in.get("text") instanceof String ? (String) in.get("text") : "";
            List<Map<String, Object>> hits = null;
            if (!text.isEmpty()) {
                Map<String, Object> q = new LinkedHashMap<>(); q.put("q", text.length() > 2000 ? text.substring(0, 2000) : text); q.put("limit", 5.0); q.put("kinds", List.of("fix", "card", "learned"));
                Object h = MindApi.core(app, "mind.query", q).get("hits");
                if (h instanceof List) hits = (List<Map<String, Object>>) h;
            }
            return Adapter.solve(in, SettingsApi.state(app).helperOn("core"), k -> MindApi.mind(app).arm(k), hits, new Random());
        });
    }
}
