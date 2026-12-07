package com.meridian.core.mind;

import com.meridian.core.data.FamilyDataProvider;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Runs the OLD Beat.java (Clean-Meridian, unchanged, against small stubs and the JVM's org.json) on random cases and
 * writes what it answers: judge, span, sentence and mark. The new Pulse must answer the same (PulseSameAsOldTest).
 * mark() reads the wall clock, so each case puts the previous beat at a distance from "now" and the answers are kept
 * relative to it.
 */
public final class Golden {
    static final String[] RUNS = { "always", "on-demand", "daily", "weekly", "core-open", "dormant", "unknown" };
    static final long[] EVERY = { 0, 5, 10, 60, 1440, 10080, 7, 2880 };
    static final long H = 3_600_000L;

    static String text(Random r, int max) {
        int n = r.nextInt(4) == 0 ? 0 : 1 + r.nextInt(max);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n; i++) b.append("ab cd/\"é".charAt(r.nextInt(8)));
        return b.toString();
    }

    public static void main(String[] a) throws Exception {
        Random r = new Random(20261207);
        JSONObject out = new JSONObject();
        long now = 100L * 24 * H;
        JSONArray judge = new JSONArray(), span = new JSONArray(), sentence = new JSONArray(), mark = new JSONArray();
        for (int k = 0; k < 4000; k++) {
            String runs = RUNS[r.nextInt(RUNS.length)]; long every = EVERY[r.nextInt(EVERY.length)];
            long up = (long) (r.nextDouble() * 30 * 24 * H);
            JSONObject beat = null;
            if (r.nextInt(5) != 0) {
                beat = new JSONObject().put("id", "x").put("at", now - (long) (r.nextDouble() * 40 * 24 * H)).put("ok", r.nextInt(4) != 0);
                if (r.nextInt(8) == 0) beat.put("off", true);
                if (!beat.getBoolean("ok") && r.nextInt(3) != 0) beat.put("err", text(r, 30));
            }
            String st = Beat.judge(runs, every, beat, now, up);
            judge.put(new JSONObject().put("runs", runs).put("every", every).put("beat", beat == null ? JSONObject.NULL : beat).put("now", now).put("up", up).put("state", st));
            String say = Beat.sentence(st, "Part " + k, every, beat, now);
            sentence.put(new JSONObject().put("state", st).put("name", "Part " + k).put("every", every).put("beat", beat == null ? JSONObject.NULL : beat)
                .put("now", now).put("say", say == null ? JSONObject.NULL : say));
        }
        for (int k = 0; k < 500; k++) {
            long ms = r.nextInt(3) == 0 ? r.nextInt(100 * 3_600_000) : (long) (r.nextDouble() * 400L * 24 * H);
            span.put(new JSONObject().put("ms", ms).put("span", Beat.span(ms)));
        }
        android.content.Context c = new android.content.Context();
        for (int k = 0; k < 3000; k++) {
            FamilyDataProvider.PORTS.clear();
            String id = "s" + k; long gap = (long) (r.nextDouble() * 20 * 60_000L);
            JSONObject prev = null; int kind = r.nextInt(4);
            long base = System.currentTimeMillis();
            if (kind > 0) {
                prev = new JSONObject().put("id", id).put("at", base - gap).put("ok", kind != 2).put("ms", 5);
                if (kind == 2) prev.put("err", r.nextInt(2) == 0 ? "boom" : text(r, 20)).put("errAt", base - gap);
                if (kind == 1 && r.nextInt(2) == 0) prev.put("err", "old error").put("errAt", base - gap - 1000);
                if (kind == 3) prev.put("off", true);
                FamilyDataProvider.publish(c, "tlm.beat", id, prev.toString());
            }
            boolean ok = r.nextInt(2) == 0; long ms = r.nextInt(5000) - 100;
            String note = r.nextInt(5) == 0 ? null : text(r, 200);
            String err = ok ? null : r.nextInt(3) == 0 ? (r.nextInt(2) == 0 ? "boom" : null) : (r.nextInt(2) == 0 ? "" : text(r, 300));
            Beat.mark(c, id, ok, ms, note, err);
            String got = FamilyDataProvider.portData(c, "tlm.beat", id);
            JSONObject b = got == null ? null : new JSONObject(got);
            boolean written = got != null && (prev == null || !got.equals(prev.toString()));
            JSONObject row = new JSONObject().put("prev", prev == null ? JSONObject.NULL : prev).put("gap", gap).put("ok", ok).put("ms", ms)
                .put("note", note == null ? JSONObject.NULL : note).put("err", err == null ? JSONObject.NULL : err).put("written", written);
            if (written) {
                row.put("b_ok", b.getBoolean("ok")).put("b_ms", b.getLong("ms")).put("b_note", b.has("note") ? b.getString("note") : JSONObject.NULL)
                   .put("b_err", b.has("err") ? b.getString("err") : JSONObject.NULL)
                   .put("b_err_kept", b.has("errAt") && prev != null && prev.has("errAt") && b.getLong("errAt") == prev.getLong("errAt"));
            }
            mark.put(row);
        }
        out.put("judge", judge).put("span", span).put("sentence", sentence).put("mark", mark);
        System.out.println(out.toString());
    }
}
