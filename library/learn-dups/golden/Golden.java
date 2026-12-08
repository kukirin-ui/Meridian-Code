package com.meridian.core.data;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/** Runs the OLD LearnDups (unchanged) on random card sets; LearnDupsTest.sameAsOld checks the new code answers the same. */
public final class Golden {
    public static void main(String[] a) throws Exception {
        Random r = new Random(20261208);
        String[] w = { "termux", "storage", "setup", "allow", "prompt", "the", "and", "kako", "što", "čvor", "žica", "llama.cpp", "c++", "a_b", "x1",
            "ok", "git", "push", "branch", "model", "port", "8080", "gguf", "build", "cmake", "đak", "Šuma" };
        JSONArray sets = new JSONArray();
        for (int k = 0; k < 400; k++) {
            List<LearnDups.Card> cs = new ArrayList<>(); JSONArray cj = new JSONArray(); int n = 2 + r.nextInt(14);
            for (int i = 0; i < n; i++) {
                LearnDups.Card c = new LearnDups.Card(); c.id = r.nextInt(25) == 0 ? "" : "c" + i;
                c.title = words(r, w, 1 + r.nextInt(4)); c.intent = r.nextInt(5) == 0 ? "" : words(r, w, r.nextInt(6));
                if (r.nextInt(4) == 0) c.fp = "t:" + r.nextInt(3);
                int nk = r.nextInt(3); for (int j = 0; j < nk; j++) c.keys.add(w[r.nextInt(w.length)]);
                if (r.nextInt(6) == 0) c.distinct.add("c" + r.nextInt(n));
                c.deleted = r.nextInt(12) == 0;
                cs.add(c);
                cj.put(new JSONObject().put("id", c.id).put("fp", c.fp).put("title", c.title).put("intent", c.intent).put("keys", new JSONArray(c.keys))
                    .put("distinct", new JSONArray(c.distinct)).put("deleted", c.deleted).put("tfp", LearnDups.textFp(c.title, c.intent)).put("words", new JSONArray(LearnDups.words(c.title))));
            }
            JSONArray cov = new JSONArray(); for (LearnDups.Card c : cs) cov.put(LearnDups.cover(c, cs.get(0).title + " " + cs.get(0).intent));
            sets.put(new JSONObject().put("cards", cj).put("count", LearnDups.count(cs)).put("cover", cov));
        }
        System.out.println(new JSONObject().put("sets", sets).toString());
    }
    static String words(Random r, String[] w, int n) { StringBuilder b = new StringBuilder(); for (int i = 0; i < n; i++) { if (i > 0) b.append(r.nextBoolean() ? " " : ", "); b.append(w[r.nextInt(w.length)]); } return b.toString(); }
}
