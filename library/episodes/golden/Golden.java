package com.meridian.core.mind;

import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs the OLD Episodes (unchanged, with the old Kernel) on random cases; EpisodesTest.sameAsOld checks the new rules answer the same. */
public final class Golden {
    public static void main(String[] a) throws Exception {
        Random r = new Random(20261208);
        String[] slots = { "chat", "code-py", "Code PY", "", null, "a", "x-1", "9x", "fixer-shell", "abcdefghijklmnopqrstuvwxyz0123456", "abcdefghijklmnopqrstuvwxyz012345" };
        String[] texts = { "fix this", " ", "", null, "q", "Make  the backup work", "make the backup work ", "```termux\nsh b.sh\n```", "```termux\nsh   b.sh\n```", "ČĆŽ šđ\tTab" };
        double[] rewards = { -1, 0, 0.0005, 0.001, 0.0011, 0.3, 0.5, 0.499, 0.8, 0.998, 0.999, 1, 1.5, -0.5, Double.NaN };
        String[] ev = { null, "", " ", "sandbox:case-7 exit 0", "termux exit 1" };
        String[] trust = { "VERIFIED", "OBSERVED", "SOURCE", "INFERRED", "UNVERIFIED", "", null, "bogus", "verified" };
        JSONArray inv = new JSONArray(), tr = new JSONArray(), ret = new JSONArray(), keys = new JSONArray();
        for (int k = 0; k < 2000; k++) {
            String s = slots[r.nextInt(slots.length)], p = texts[r.nextInt(texts.length)], q = texts[r.nextInt(texts.length)]; double w = rewards[r.nextInt(rewards.length)];
            if (r.nextInt(50) == 0) p = new String(new char[Episodes.TEXT_MAX + r.nextInt(2)]).replace('\0', 'x');
            String why = Episodes.invalid(s, p, q, w);
            inv.put(new JSONObject().put("s", s == null ? JSONObject.NULL : s).put("p", p == null ? JSONObject.NULL : p).put("q", q == null ? JSONObject.NULL : q)
                .put("w", Double.isNaN(w) ? "NaN" : (Object) w).put("why", why == null ? JSONObject.NULL : why));
        }
        for (double w : rewards) for (String e : ev) tr.put(new JSONObject().put("w", Double.isNaN(w) ? "NaN" : (Object) w).put("e", e == null ? JSONObject.NULL : e).put("t", Episodes.trust(w, e).name()));
        for (double w : rewards) for (String t : trust) for (long d : new long[] { 0, 89, 90, 91, 179, 180, 181, 3000 }) {
            long age = d * Episodes.DAY + (r.nextBoolean() ? 1 : 0);
            String why = Episodes.retireWhy(w, t, age);
            ret.put(new JSONObject().put("w", Double.isNaN(w) ? "NaN" : (Object) w).put("t", t == null ? JSONObject.NULL : t).put("age", age).put("why", why == null ? JSONObject.NULL : why));
        }
        for (int k = 0; k < 300; k++) {
            String s = slots[r.nextInt(slots.length)], p = texts[r.nextInt(texts.length)], q = texts[r.nextInt(texts.length)];
            keys.put(new JSONObject().put("s", s == null ? JSONObject.NULL : s).put("p", p == null ? JSONObject.NULL : p).put("q", q == null ? JSONObject.NULL : q).put("k", Episodes.key(s, p, q)));
        }
        System.out.println(new JSONObject().put("invalid", inv).put("trust", tr).put("retire", ret).put("key", keys).toString());
    }
}
