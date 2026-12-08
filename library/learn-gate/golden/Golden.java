package com.meridian.core.mind;

import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs the OLD CoreLearnGate (unchanged) on random cards and URLs; LearnGateSameAsOldTest checks the new gate answers the same. */
public final class Golden {
    static final Random R = new Random(20261208);
    static String pick(String[] a) { return a[R.nextInt(a.length)]; }
    static final String[] URL = { "https://wiki.termux.com/wiki/Storage", "https://github.com/termux/termux-app/issues/1", "https://www.termux.com/b",
        "https://a.example.org/x", "http://b.example.org/y", "https://a.bbc.co.uk/x", "https://b.bbc.co.uk/y", "https://x.gov.hr/a", "https://news.ac.jp/p",
        "ftp://x.org/a", "http://127.0.0.1/b", "http://localhost/c", "https://user:pw@secure.net/a", "https://host.io:8443/a?b=c#d", "https://a.org/ x|y",
        "https://[::1]/a", "notaurl", "", "https://single/a", "HTTPS://UPPER.COM/A", "https://ex.com", "https://a.b.c.d.e.org/z", "https://co.uk/a" };
    static final String[] SENT = { "Solar panels turn light into electricity using photovoltaic cells.", "The efficiency of a typical panel is about 20 percent.",
        "The inverter converts direct current into alternating current.", "Cleaning panels twice a year keeps output close to the rated value.",
        "Panels are installed on roofs in many countries.", "Solar power is the cheapest new electricity in most markets." };
    static String text(int max) {
        String[] w = { "termux", "storage", "run", "the", "setup", "allow", "prompt", "password", "api key", "bearer", "123-45-6789", "1234567812345678", "x", "Android 14+" };
        StringBuilder b = new StringBuilder(); int n = R.nextInt(6) == 0 ? R.nextInt(2) : 2 + R.nextInt(max);
        for (int i = 0; i < n; i++) { if (i > 0) b.append(' '); b.append(R.nextInt(12) == 0 ? pick(w) : pick(new String[] { "termux", "storage", "give", "access", "shared", "run", "allow" })); }
        return b.toString();
    }
    static Object val(String s) { return R.nextInt(40) == 0 ? (Object) (R.nextInt(3) == 0 ? 7 : 2.5) : s; }

    public static void main(String[] a) throws Exception {
        JSONArray cards = new JSONArray(), hosts = new JSONArray();
        for (int k = 0; k < 6000; k++) {
            String raw;
            int kind = R.nextInt(30);
            if (kind == 0) raw = "{not json";
            else if (kind == 1) raw = null;
            else if (kind == 2) { StringBuilder big = new StringBuilder("{\"from\":\"nullcloud:learn\",\"title\":\""); while (big.length() < 12100) big.append("aaaaaaaaaa"); raw = big.append("\"}").toString(); }
            else {
                JSONObject c = new JSONObject();
                c.put("from", pick(new String[] { "nullcloud:learn", "nullcloud:learn", "nullcloud:read", "nullcloud:read", "owner", "" }));
                if (R.nextInt(15) != 0) c.put("title", val(text(6)));
                if (R.nextInt(15) != 0) c.put("intent", val(text(8)));
                if (R.nextInt(15) != 0) c.put("method", R.nextInt(5) == 0 ? "How it was made: model-free. Source: text the owner pasted." : val(text(10)));
                StringBuilder ex = new StringBuilder("Source excerpt:");
                int nq = R.nextInt(4) == 0 ? -1 : R.nextInt(7);
                JSONArray qa = new JSONArray();
                for (int i = 0; i < Math.max(0, nq); i++) {
                    String ans = SENT[R.nextInt(SENT.length)];
                    if (R.nextInt(3) != 0) ex.append(R.nextBoolean() ? "\n" : "  ").append(R.nextBoolean() ? ans : ans.toUpperCase());
                    if (R.nextInt(25) == 0) { qa.put("not an object"); continue; }
                    String q = R.nextInt(8) == 0 ? "Not a question" : "Complete from the source: question " + (i + 1) + "?";
                    qa.put(new JSONObject().put("q", q).put("a", R.nextInt(12) == 0 ? "short" : ans));
                }
                if (R.nextInt(15) != 0) c.put("context", R.nextInt(6) == 0 ? val(text(4)) : ex.toString());
                if (nq >= 0) c.put("qa", R.nextInt(20) == 0 ? (Object) "x" : qa);
                if (R.nextInt(8) != 0) {
                    JSONArray s = new JSONArray(); int n = R.nextInt(5);
                    for (int i = 0; i < n; i++) s.put(R.nextInt(20) == 0 ? (Object) 5 : pick(URL));
                    c.put("sources", R.nextInt(25) == 0 ? (Object) "https://a.org/x" : s);
                }
                raw = c.toString();
            }
            CoreLearnGate.Decision d = CoreLearnGate.check(raw);
            cards.put(new JSONObject().put("raw", raw == null ? JSONObject.NULL : raw).put("allow", d.allow).put("reason", d.reason).put("n", d.independentDomains));
        }
        for (String u : URL) hosts.put(new JSONObject().put("u", u).put("d", CoreLearnGate.registrable(u) == null ? JSONObject.NULL : CoreLearnGate.registrable(u)));
        System.out.println(new JSONObject().put("cards", cards).put("hosts", hosts).toString());
    }
}
