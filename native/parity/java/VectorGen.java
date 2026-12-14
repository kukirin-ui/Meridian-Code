import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.*;

import meridian.kernel.bandit.Arm;
import meridian.kernel.bandit.Ranker;
import meridian.kernel.db.Db;
import meridian.kernel.text.Text;
import meridian.kernel.trust.Env;
import meridian.kernel.trust.Trust;
import meridian.library.card.CardKnowledge;
import meridian.library.cardsearch.CardSearch;
import meridian.library.mind.Mind;
import meridian.voice.aurora.Dsp;
import meridian.voice.aurora.Learning;
import meridian.voice.aurora.Learning.*;
import meridian.voice.aurora.SpeechGate;

/**
 * Parity vectors: runs the built Java (Learning, kernel/bandit, card-search, CardKnowledge trust, Mind.query/rank, Text) on
 * seeded random inputs and writes inputs and outputs as JSON. Floats and doubles are written as their IEEE bits so Rust is
 * compared bit for bit.
 */
public final class VectorGen {
    static final Random R = new Random(20261214L);
    static final int[] LONE = { 0 };

    static String q(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (Character.isHighSurrogate(c) && i + 1 < s.length() && Character.isLowSurrogate(s.charAt(i + 1))) { b.append(c).append(s.charAt(++i)); }
            else if (Character.isSurrogate(c)) LONE[0]++;   /* a pair cut by clip(): JSON (and Rust) text cannot carry it; Rust's clip leaves it out */
            else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
            else b.append(c);
        }
        return b.append('"').toString();
    }
    static String j(Object o) {
        if (o == null) return "null";
        if (o instanceof String) return q((String) o);
        if (o instanceof Float) return Long.toString(Float.floatToRawIntBits((Float) o) & 0xFFFFFFFFL);
        if (o instanceof Double) return Long.toString(Double.doubleToRawLongBits((Double) o));
        if (o instanceof Number || o instanceof Boolean) return o.toString();
        if (o instanceof Map) { StringBuilder b = new StringBuilder("{"); for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) { if (b.length() > 1) b.append(','); b.append(q(String.valueOf(e.getKey()))).append(':').append(j(e.getValue())); } return b.append('}').toString(); }
        if (o instanceof Collection) { StringBuilder b = new StringBuilder("["); for (Object x : (Collection<?>) o) { if (b.length() > 1) b.append(','); b.append(j(x)); } return b.append(']').toString(); }
        throw new IllegalArgumentException(o.getClass().toString());
    }
    static Map<String, Object> m(Object... kv) { Map<String, Object> o = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]); return o; }

    static final String[] WORDS = { "segmentation", "fault", "NameError", "import", "ImportError", "gradle", "build", "failed", "token", "x", "ć", "čćžšđ",
        "Straße", "İstanbul", "ΑΒΓ", "日本語", "🙂", "a_b.c", "OR", "NEAR", "\"q\"", "(y*)", "--", "0x1F", "42", "kotlin", "termux", "ŉ", "Ǆ", "ǅ", "ﬃ", "\uD835\uDC00\uD835\uDC01", "١٢٣", "Ⅻ", "²" };
    static String text(int n) { StringBuilder b = new StringBuilder(); for (int i = 0; i < n; i++) { if (i > 0) b.append(R.nextInt(5) == 0 ? ", " : " "); b.append(WORDS[R.nextInt(WORDS.length)]); } return b.toString(); }
    /* random UTF-16 units, but only well-formed text: Rust strings (and JNI's UTF-8 hand-over) carry no lone surrogates */
    static String noise(int n) { StringBuilder b = new StringBuilder(); for (int i = 0; i < n; i++) { char c = (char) (R.nextInt(3) == 0 ? R.nextInt(0x3000) : R.nextInt(3) == 0 ? R.nextInt(0x10000) : 32 + R.nextInt(95)); if (Character.isSurrogate(c)) b.appendCodePoint(0x10000 + R.nextInt(0x100000)); else b.append(c); } return b.toString(); }
    static Float maybe(float v) { return R.nextInt(6) == 0 ? null : v; }
    static float g(float mean, float sd) { return (float) (mean + sd * R.nextGaussian()); }

    static TurnSummary turn(long at) {
        int ms = 300 + R.nextInt(6000);
        List<Integer> pauses = new ArrayList<>(); int np = R.nextInt(6); for (int i = 0; i < np; i++) pauses.add(100 + R.nextInt(900));
        Decision d = R.nextInt(5) == 0 ? (R.nextBoolean() ? Decision.HOLD : Decision.REJECT) : Decision.ACCEPT;
        List<String> reasons = d == Decision.ACCEPT ? new ArrayList<>() : new ArrayList<>(Arrays.asList(R.nextBoolean() ? "LOW_SNR" : "CLIPPED", "TOO_SHORT"));
        return new TurnSummary(at, ms, R.nextFloat(), maybe(g(4f, 1.5f)), maybe(g(5f, 2f)), g(-30f, 5f), g(20f, 6f), R.nextFloat() * 0.02f,
            maybe(g(4f, 1f)), maybe(g(1500f, 300f)), pauses, d, reasons);
    }
    static Map<String, Object> turnJson(TurnSummary t) {
        return m("atMs", t.atMs, "ms", t.ms, "voicedRatio", t.voicedRatio, "pitchSt", t.pitchSt, "pitchRangeSt", t.pitchRangeSt, "levelDb", t.levelDb, "snrDb", t.snrDb,
            "clipped", t.clipped, "syllablesPerS", t.syllablesPerS, "centroidHz", t.centroidHz, "pausesMs", t.pausesMs, "decision", t.decision.name(), "reasons", t.reasons);
    }
    static Map<String, Object> statJson(FeatureStat s) { return m("median", s.median, "mad", s.mad, "n", s.n, "confidence", s.confidence); }
    static Map<String, Object> featsJson(Map<Feature, FeatureStat> f) { Map<String, Object> o = new LinkedHashMap<>(); for (Map.Entry<Feature, FeatureStat> e : f.entrySet()) o.put(e.getKey().name(), statJson(e.getValue())); return o; }
    static Map<String, Object> sessionJson(SessionSummary s) { return s == null ? null : m("atMs", s.atMs, "turns", s.turns, "voicedMin", s.voicedMin, "features", featsJson(s.features)); }
    static Map<String, Object> profileJson(Profile p) { List<Object> ss = new ArrayList<>(); for (SessionSummary s : p.sessions) ss.add(sessionJson(s)); return m("revision", p.revision, "identity", featsJson(p.identity), "sessions", ss, "applied", p.applied); }
    static Map<String, Object> learnerJson(Learner L) {
        List<Object> h = new ArrayList<>(); for (Profile p : L.history) h.add(profileJson(p));
        List<Object> l = new ArrayList<>(); for (LedgerEvent e : L.ledger) l.add(m("atMs", e.atMs, "type", e.type, "detail", e.detail, "revision", e.revision));
        return m("profile", profileJson(L.profile()), "history", h, "ledger", l, "pending", L.pendingTurns());
    }

    /* org.json's number text (JSONObject.numberToString): a whole double as a long, else Double.toString */
    static String num(double d) { return d == (long) d ? Long.toString((long) d) : Double.toString(d); }
    static String stateText(Learner L) {
        StringBuilder b = new StringBuilder("{\"profile\":").append(profileText(L.profile())).append(",\"history\":[");
        for (int i = 0; i < L.history.size(); i++) { if (i > 0) b.append(','); b.append(profileText(L.history.get(i))); }
        b.append("],\"ledger\":[");
        List<LedgerEvent> led = L.ledger.subList(Math.max(0, L.ledger.size() - 500), L.ledger.size());
        for (int i = 0; i < led.size(); i++) { LedgerEvent e = led.get(i); if (i > 0) b.append(','); b.append("{\"at\":").append(e.atMs).append(",\"type\":").append(q(e.type)).append(",\"detail\":").append(q(e.detail)).append(",\"revision\":").append(e.revision).append('}'); }
        return b.append("]}").toString();
    }
    static String featsText(Map<Feature, FeatureStat> f) {
        StringBuilder b = new StringBuilder("{");
        for (Map.Entry<Feature, FeatureStat> e : f.entrySet()) { if (b.length() > 1) b.append(','); FeatureStat s = e.getValue();
            b.append(q(e.getKey().name())).append(":{\"median\":").append(num(s.median)).append(",\"mad\":").append(num(s.mad)).append(",\"n\":").append(s.n).append(",\"conf\":").append(num(s.confidence)).append('}'); }
        return b.append('}').toString();
    }
    static String profileText(Profile p) {
        StringBuilder b = new StringBuilder("{\"revision\":").append(p.revision).append(",\"identity\":").append(featsText(p.identity)).append(",\"applied\":{");
        int i = 0; for (Map.Entry<String, Integer> e : p.applied.entrySet()) { if (i++ > 0) b.append(','); b.append(q(e.getKey())).append(':').append(e.getValue()); }
        b.append("},\"sessions\":[");
        for (int k = 0; k < p.sessions.size(); k++) { SessionSummary s = p.sessions.get(k); if (k > 0) b.append(',');
            b.append("{\"at\":").append(s.atMs).append(",\"turns\":").append(s.turns).append(",\"voicedMin\":").append(num(s.voicedMin)).append(",\"features\":").append(featsText(s.features)).append('}'); }
        return b.append("]}").toString();
    }

    static List<Object> learning() {
        List<Object> out = new ArrayList<>();
        for (int sc = 0; sc < 60; sc++) {
            int minTurns = 2 + R.nextInt(4), minSessions = 2 + R.nextInt(3), keep = 3 + R.nextInt(20);
            float minVoiced = R.nextFloat() * 2f, minAgree = 0.3f + R.nextFloat() * 0.6f;
            Learner L = sc == 0 ? new Learner() : new Learner(minTurns, minSessions, minVoiced, minAgree, keep);
            List<Object> ops = new ArrayList<>(); long at = 1_765_000_000_000L;
            int steps = 40 + R.nextInt(300);
            for (int s = 0; s < steps; s++) {
                at += 1000 + R.nextInt(100000);
                int k = R.nextInt(100); Map<String, Object> op;
                if (k < 70) { TurnSummary t = turn(at); op = m("op", "observe", "turn", turnJson(t), "result", L.observe(t).name()); }
                else if (k < 88) { op = m("op", "finishSession", "atMs", at); op.put("result", sessionJson(L.finishSession(at))); }
                else if (k < 93) { List<Object> ps = new ArrayList<>(); for (Proposal p : L.proposals()) ps.add(m("key", p.key, "value", p.value, "why", p.why)); op = m("op", "proposals", "result", ps);
                    if (!L.proposals().isEmpty() && R.nextBoolean()) { Proposal p = L.proposals().get(0); L.approve(p.key, p.value, at); op.put("approve", m("key", p.key, "value", p.value, "atMs", at)); } }
                else if (k < 97) { int to = R.nextInt(Math.max(1, L.profile().revision + 2)); op = m("op", "rollback", "to", to, "atMs", at, "result", L.rollback(to, at)); }
                else if (k < 98) { L.reset(at); op = m("op", "reset", "atMs", at); }
                else { op = m("op", "approve", "key", R.nextBoolean() ? "riseDb" : "custom", "value", R.nextInt(30), "atMs", at); L.approve((String) op.get("key"), (Integer) op.get("value"), at); }
                ops.add(op);
            }
            out.add(m("config", sc == 0 ? null : m("minTurns", minTurns, "minSessions", minSessions, "minVoicedMin", minVoiced, "minAgreement", minAgree, "keepSessions", keep),
                "ops", ops, "final", learnerJson(L), "stateText", stateText(L)));
        }
        return out;
    }

    static List<Object> summarise() {
        List<Object> out = new ArrayList<>();
        for (int c = 0; c < 400; c++) {
            int n = R.nextInt(200); long start = 1000L * R.nextInt(1000);
            List<Dsp.Frame> fr = new ArrayList<>(); List<Object> fj = new ArrayList<>();
            float base = R.nextFloat() * 0.2f;
            for (int i = 0; i < n; i++) {
                long a = start + 20L * i; float rms = Math.abs(base + 0.05f * (float) R.nextGaussian());
                Float hz = R.nextInt(4) == 0 ? null : 80f + R.nextFloat() * 300f; float conf = R.nextFloat();
                Float cen = R.nextInt(5) == 0 ? null : 500f + R.nextFloat() * 3000f; float clipped = R.nextInt(30) == 0 ? R.nextFloat() * 0.01f : 0f;
                fr.add(new Dsp.Frame(a, rms, rms * 1.5f, clipped, 0.1f, hz, conf, cen, 0.3f));
                fj.add(m("atMs", a, "rms", rms, "clipped", clipped, "pitchHz", hz, "pitchConf", conf, "centroidHz", cen));
            }
            List<Integer> pauses = new ArrayList<>(); for (int i = R.nextInt(4); i > 0; i--) pauses.add(R.nextInt(800));
            long end = start + 20L * n + R.nextInt(400);
            float floor = 0.001f + R.nextFloat() * 0.02f; boolean echo = R.nextInt(10) == 0, route = R.nextInt(15) == 0;
            TurnSummary t = Learning.summarise(new SpeechGate.Turn(start, fr, pauses, end), floor, echo, route);
            out.add(m("startMs", start, "endMs", end, "frames", fj, "pausesMs", pauses, "floor", floor, "echo", echo, "routeChanged", route, "result", turnJson(t)));
        }
        return out;
    }

    static List<Object> text() {
        List<Object> out = new ArrayList<>();
        for (int c = 0; c < 3000; c++) {
            String s = c % 3 == 0 ? noise(R.nextInt(80)) : text(R.nextInt(14));
            if (c % 97 == 0) s = text(120);
            List<String> terms = CardSearch.terms(s);
            out.add(m("s", s, "tokens", Text.tokens(s), "terms", terms, "match", CardSearch.match(terms), "fts12", Mind.ftsQuery(Text.tokens(s), 12), "fts24", Mind.ftsQuery(Text.tokens(s), 24),
                "simhash", Text.simhash(Text.tokens(s)), "hash", s.hashCode()));
        }
        return out;
    }

    static List<Object> score() {
        List<Object> out = new ArrayList<>();
        for (int c = 0; c < 3000; c++) {
            String qs = text(1 + R.nextInt(5)), sig = text(R.nextInt(6)), et = text(R.nextInt(10)), file = R.nextBoolean() ? "src/a_b.c" : text(1), code = text(R.nextInt(12));
            double count = R.nextInt(4) == 0 ? R.nextInt(1000) : R.nextInt(5);
            List<String> t = c % 50 == 0 ? new ArrayList<>() : CardSearch.terms(qs);
            out.add(m("terms", t, "sig", sig, "etext", et, "file", file, "code", code, "count", count, "score", CardSearch.score(t, sig, et, file, code, count)));
        }
        return out;
    }

    static List<Object> trust() {
        List<Object> out = new ArrayList<>();
        String[] labels = { "UNVERIFIED", "INFERRED", "SOURCE", "OBSERVED", "VERIFIED", " verified ", "bogus", "", null };
        String[] ev = { "verify-pass", "verify-fail", "measured", "source", "inferred", "confirm", "other", null };
        String[] envs = { "", "sdk=37;dev=SM-S942B;core=118", "sdk=36;dev=SM-S942B;core=118", "sdk=37;dev=Pixel 9;core=2", "sdk=37", "dev=X", "junk", ";;sdk=37;" };
        String[] kinds = { "fix", "lesson" }, tiers = { "", "verified", "proven" }, sources = { "", "diagnose", "user", "sandbox" };
        for (String l : labels) {
            Trust t = Trust.of(l);
            for (String e : ev) out.add(m("kind", "after", "label", l, "evidence", e, "result", t.after(e).name()));
            for (String re : envs) for (String now : envs) out.add(m("kind", "env", "label", l, "recordEnv", re, "now", now, "scoped", Env.scoped(t, re, now).name(), "note", Env.scopeNote(t, re, now)));
            for (String k : kinds) for (String ti : tiers) for (String so : sources) out.add(m("kind", "shown", "card", l, "k", k, "tier", ti, "source", so, "result", CardKnowledge.shownTrust(l, k, ti, so)));
            for (double rw : new double[] { 0, 0.0005, 0.3, 0.5, 0.9, 0.9995, 1 }) for (boolean evd : new boolean[] { true, false }) for (String scope : new String[] { "", "sandbox", "measured" }) for (boolean other : new boolean[] { true, false })
                out.add(m("kind", "outcome", "label", l, "reward", rw, "evidence", evd, "scope", scope, "otherApp", other, "result", Mind.afterOutcome(t, rw, evd, scope, other).name()));
        }
        for (int i = 0; i < 2000; i++) { double v = (R.nextDouble() - 0.5) * Math.pow(10, R.nextInt(12) - 4); if (i % 7 == 0) v = Math.floor(v * 2000) / 2000; out.add(m("kind", "round", "v", v, "result", Mind.round(v), "text", Double.toString(Mind.round(v)))); }
        return out;
    }

    /** a database that returns the given candidate rows and arms: the SQL ran in SQLite; what is compared is the ranking after it */
    static final class FakeDb implements Db {
        List<Map<String, Object>> rows = new ArrayList<>(); Map<String, double[]> arms = new HashMap<>();
        public void exec(String sql, Object... args) { }
        public List<Map<String, Object>> rows(String sql, Object... args) {
            if (sql.contains("FROM text_fts f JOIN doc d")) return rows;
            if (sql.startsWith("SELECT alpha, beta")) {
                double[] a = arms.get((String) args[0]); List<Map<String, Object>> o = new ArrayList<>();
                if (a != null) o.add(m("alpha", a[0], "beta", a[1], "n", (long) a[2])); return o;
            }
            throw new IllegalStateException(sql);
        }
    }
    static List<Object> mind() {
        List<Object> out = new ArrayList<>();
        String[] trusts = { "UNVERIFIED", "INFERRED", "SOURCE", "OBSERVED", "VERIFIED", "junk" }, envs = { "", "sdk=37;dev=SM-S942B;core=118", "sdk=36;dev=SM-S942B;core=1" }, kinds = { "doc", "card", "skill", "ctx" };
        for (int c = 0; c < 500; c++) {
            FakeDb db = new FakeDb(); String here = envs[R.nextInt(envs.length)];
            Mind mind = new Mind(db, () -> 0L, () -> "id").here(() -> here);
            int n = R.nextInt(40); List<Object> rowsJ = new ArrayList<>(); Map<String, Object> armsJ = new LinkedHashMap<>();
            for (int i = 0; i < n; i++) {
                String id = "r-" + R.nextInt(15);
                String txt = R.nextInt(4) == 0 ? "same text" : text(R.nextInt(40)); if (R.nextInt(30) == 0) txt = text(400);
                Map<String, Object> r = m("id", id, "kind", kinds[R.nextInt(4)], "title", text(3), "text", txt, "trust", trusts[R.nextInt(trusts.length)], "url", R.nextBoolean() ? "" : "https://x/" + i,
                    "env", envs[R.nextInt(envs.length)], "quarantine", R.nextInt(8) == 0 ? "contradicts c-1" : "", "s", R.nextDouble() * 20 + (R.nextInt(10) == 0 ? 3.0 : 0));
                db.rows.add(r); rowsJ.add(r);
                if (R.nextBoolean() && !db.arms.containsKey("use:" + id)) { double[] a = { R.nextDouble() * 10 + 0.001, R.nextDouble() * 10 + 0.001, R.nextInt(50) }; db.arms.put("use:" + id, a); armsJ.put("use:" + id, Arrays.asList(a[0], a[1], (long) a[2])); }
            }
            Map<String, Object> in = m("q", c % 40 == 0 ? "!" : text(1 + R.nextInt(4)), "limit", (long) R.nextInt(60) - 3);
            if (R.nextBoolean()) in.put("kinds", Arrays.asList(kinds).subList(0, 1 + R.nextInt(4)));
            if (R.nextInt(4) == 0) in.put("quarantined", true);
            Map<String, Object> res = mind.query(in);
            out.add(m("here", here, "in", in, "rows", rowsJ, "arms", armsJ, "result", res));
        }
        return out;
    }

    static List<Object> rank() {
        List<Object> out = new ArrayList<>();
        for (int c = 0; c < 400; c++) {
            FakeDb db = new FakeDb(); Mind mind = new Mind(db, () -> 0L, () -> "id"); Map<String, Object> armsJ = new LinkedHashMap<>();
            List<Object> acts = new ArrayList<>(); int na = 1 + R.nextInt(10); String ctx = c % 3 == 0 ? "" : "ctx";
            for (int i = 0; i < na; i++) { String a = R.nextInt(8) == 0 ? "" : "act-" + R.nextInt(12); acts.add(a);
                if (R.nextBoolean() && !a.isEmpty()) { double[] v = { R.nextDouble() * 30 + 0.001, R.nextDouble() * 30 + 0.001, R.nextInt(200) }; db.arms.put("chat:" + a + "|" + ctx, v); armsJ.put("chat:" + a + "|" + ctx, Arrays.asList(v[0], v[1], (long) v[2])); } }
            Map<String, Object> in = m("actions", acts); if (!ctx.isEmpty()) in.put("ctx", ctx);
            if (R.nextInt(3) == 0) in.put("prior", Arrays.asList(R.nextInt(5) == 0 ? 0.0 : R.nextDouble() * 3, R.nextDouble() * 3));
            long seed = R.nextLong();
            out.add(m("in", in, "arms", armsJ, "seed", seed, "result", mind.rank(in, "chat", new Random(seed))));
        }
        return out;
    }

    static List<Object> bandit() {
        List<Object> out = new ArrayList<>();
        for (int c = 0; c < 200; c++) {
            double lambda = c % 5 == 0 ? 1.0 : 0.5 + R.nextDouble() * 0.5; long seed = R.nextLong();
            Ranker r = new Ranker(lambda); Random rnd = new Random(seed);
            List<String> acts = new ArrayList<>(); for (int i = 1 + R.nextInt(6); i > 0; i--) acts.add("a" + R.nextInt(8));
            List<Object> ops = new ArrayList<>();
            for (int s = 0; s < 150; s++) {
                String ctx = R.nextInt(3) == 0 ? null : "ctx" + R.nextInt(2);
                int k = R.nextInt(10);
                if (k < 5) { String pick = r.choose(acts, ctx, rnd); ops.add(m("op", "choose", "ctx", ctx, "result", pick)); }
                else if (k < 9) { String a = acts.get(R.nextInt(acts.size())); double rw = R.nextInt(5) == 0 ? R.nextDouble() * 1.4 - 0.2 : R.nextInt(2); r.update(a, ctx, rw); Arm arm = r.arm(a, ctx);
                    ops.add(m("op", "update", "action", a, "ctx", ctx, "reward", rw, "alpha", arm.alpha, "beta", arm.beta, "n", arm.n)); }
                else ops.add(m("op", "rank", "ctx", ctx, "result", r.rank(acts, ctx)));
            }
            out.add(m("lambda", lambda, "seed", seed, "actions", acts, "ops", ops));
        }
        return out;
    }

    static List<Object> random() {
        List<Object> rs = new ArrayList<>();
        for (int c = 0; c < 50; c++) { long seed = R.nextLong(); Random x = new Random(seed); List<Object> v = new ArrayList<>(); for (int i = 0; i < 40; i++) v.add(i % 2 == 0 ? (Object) x.nextDouble() : (Object) x.nextGaussian()); rs.add(m("seed", seed, "seq", v)); }
        List<Object> logs = new ArrayList<>();
        for (int i = 0; i < 20000; i++) { double v = i % 2 == 0 ? R.nextDouble() : Math.abs(R.nextGaussian()) * Math.pow(10, R.nextInt(40) - 20); logs.add(Arrays.asList(v, StrictMath.log(v))); }
        return Arrays.asList(rs, logs);
    }

    public static void main(String[] a) throws Exception {
        String js = j(m("learning", learning(), "summarise", summarise(), "text", text(), "score", score(), "trust", trust(), "mind", mind(), "rank", rank(), "bandit", bandit(), "random", random()));
        Files.write(Paths.get(a[0]), js.getBytes(StandardCharsets.UTF_8));
        System.out.println("lone surrogates left out of the vectors (pairs cut by clip): " + LONE[0]);
    }
}
