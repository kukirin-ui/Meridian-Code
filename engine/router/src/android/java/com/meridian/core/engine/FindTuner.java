package com.meridian.core.engine;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.bus.ports.Ports;
import meridian.engine.router.Ask;
import meridian.kernel.json.Json;
import meridian.library.modelcontext.FindTune;
import meridian.library.search.Search;

/**
 * The search's bars, measured with the models this phone runs (library/model-context FindTune): asked through the search
 * server in Termux as every app asks, kept in Core and used by every app's knowledge.find. The Caretaker runs it at rest when
 * the cards or the models changed; the Self-Test runs it when the owner asks. Never on the UI thread: it takes minutes.
 */
public final class FindTuner {
    private FindTuner() { }

    static final String STORE = "meridian-find";
    /** what one search may take here: the reranker is measured with the same time an app gives it */
    static final int BUDGET_MS = 1400;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(STORE, Context.MODE_PRIVATE); }

    /** the last measured bars, when Core starts */
    public static void load(Context c) {
        SharedPreferences p = prefs(c); String of = p.getString("of", "");
        if (!of.isEmpty()) Ask.bars(new FindTune.Bars(p.getFloat("near", 0.55f), p.getFloat("yes", 0.5f), of));
    }

    /** what the search runs with now (cards and models), "" when it does not answer or is being built again */
    @SuppressWarnings("unchecked")
    public static String running() {
        try {
            Map<String, Object> h = (Map<String, Object>) Json.parse(http("GET", "/health", null, 3000));
            return Boolean.TRUE.equals(h.get("ready")) ? h.get("pack") + "|" + h.get("model") + "|" + h.get("embedding_model") : "";
        } catch (Exception e) { return ""; }
    }

    /** true when the search answers and its bars were never measured with these cards and models */
    public static boolean due(Context c) { String now = running(); return !now.isEmpty() && !now.equals(prefs(c).getString("of", "")); }

    /** ask the whole question set, choose the bars, keep them */
    public static FindTune.Result run(Context c) {
        String of = running();
        if (of.isEmpty()) return Ask.tune(null, "");
        try { http("POST", "/search", "{\"query\":\"wake the reranker\",\"kind\":\"fix\"}", 8000); Thread.sleep(8000); }   /* it sleeps when idle; the first search wakes it */
        catch (Exception e) { Log.w("engine.router", "the reranker was not woken", e); }
        FindTune.Result r = Ask.tune(FindTuner::ask, of);
        SharedPreferences.Editor e = prefs(c).edit().putString("report", r.report).putLong("at", System.currentTimeMillis());
        if (of.equals(r.bars.of)) { Ask.bars(r.bars); e.putString("of", of).putFloat("near", (float) r.bars.near).putFloat("yes", (float) r.bars.yes); }
        e.apply();
        return r;
    }

    @SuppressWarnings("unchecked")
    private static List<Search.Hit> ask(String q, List<String> also) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("query", q); body.put("limit", 10); body.put("kind", "fix"); body.put("budget_ms", BUDGET_MS); body.put("also", also);
        List<Search.Hit> out = new ArrayList<>();
        for (Object o : (List<Object>) ((Map<String, Object>) Json.parse(http("POST", "/search", Json.json(body), 4000))).get("results")) {
            Map<String, Object> m = (Map<String, Object>) o; Object yes = m.get("rerank");
            Search.Hit h = Ask.hit(String.valueOf(m.get("id")), ((Number) m.get("cosine")).doubleValue(), yes instanceof Number ? ((Number) yes).doubleValue() : Double.NaN);
            if (h != null) out.add(h);
        }
        return out;
    }

    private static String http(String method, String path, String body, int readMs) throws Exception {
        int port = Ports.model("search");
        if (port < 1) throw new java.io.IOException("the port table has no search index");
        HttpURLConnection h = (HttpURLConnection) new URL("http://127.0.0.1:" + port + path).openConnection();
        try {
            h.setRequestMethod(method); h.setConnectTimeout(1500); h.setReadTimeout(readMs);
            if (body != null) { h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json"); try (OutputStream o = h.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); } }
            if (h.getResponseCode() != 200) throw new java.io.IOException("the search answered " + h.getResponseCode());
            ByteArrayOutputStream got = new ByteArrayOutputStream(); byte[] buf = new byte[8192];
            try (InputStream in = h.getInputStream()) { for (int n; (n = in.read(buf)) > 0; ) got.write(buf, 0, n); }
            return new String(got.toByteArray(), StandardCharsets.UTF_8);
        } finally { h.disconnect(); }
    }
}
