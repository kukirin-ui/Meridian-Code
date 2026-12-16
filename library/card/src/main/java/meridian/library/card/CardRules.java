package meridian.library.card;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import meridian.kernel.json.Json;

/**
 * The rules of the family's fix library (Core owns it; library/store keeps it in SQLite). Plain Java, no Android classes, so the JVM
 * test runs it as it is. Card shape (docs: gen-contract, window.MeridianLibrary):
 *   { id, kind: "fix", tier, lang, error: { signature, text }, wrong, fixed, file, line, lines, test: { cmd, hash },
 *     tools: { name: version }, source, app, at }   plus Core's own: count, first
 * Core decides here, never the app: what a valid card is (size limits per field, so one bad writer cannot fill the store or
 * a Binder answer), which cards are the same (lang + error signature + hash of the fixed text), and how two of them merge.
 * 2.6.31, lessons: kind "lesson" is a change a model tried that the Sandbox ran and refused (tier "failed"):
 *   { kind: "lesson", tier: "failed", lang, error: { signature, text }, wrong, tried, file, line, outcome, by, view, source }
 * outcome: "output" (ran, printed something else), "crash", "build" (did not build or parse) or "timeout"; by: which model
 * line tried it; view: what the debugger saw when that attempt ran. The same lesson is lang + signature + wrong + tried.
 * A lesson never stands against a proven fix: one whose tried text is a fix's fixed text for the same error is refused,
 * and a fix that arrives later retires the lessons it contradicts (LibStore). Contradiction key: lang + signature +
 * the changed text (fixed for a fix, tried for a lesson), see ckey().
 */
public final class CardRules {
    private CardRules() { }

    /* Size limits per field. A whole card stays under the port limit, so a search answer of a few cards fits one Binder call. */
    /* MAX_CARD is a port's limit (Core's PortRules.MAX_BYTES) */
    public static final int MAX_CARD = 65536, MAX_SIG = 300, MAX_ETEXT = 4000, MAX_CODE = 16000, MAX_FILE = 400,
        MAX_CMD = 1000, MAX_HASH = 128, MAX_TOOLS = 32, MAX_TOOL = 64, MAX_LINES = 2000;
    public static final String[] SOURCES = { "generator", "diagnose", "code", "user" };
    /* "proven": the Sandbox ran it. "verified": a check passed again on the phone after the repair (Parallel's Diagnose).
       Two words, so a card never claims more than what really happened to it. */
    public static final String[] TIERS = { "proven", "verified" };
    public static final String[] KINDS = { "fix", "lesson" };
    public static final String[] OUTCOMES = { "output", "crash", "build", "timeout" };
    public static final int MAX_VIEW = 2000, MAX_BY = 64;
    /* the apps that may add cards; Gaming carries no knowledge (suite decision) */
    public static final String[] WRITERS = { "chat", "parallel", "nullcloud" };

    /** A checked card: the stored map plus the parts LibStore indexes. */
    public static final class Card {
        public final Map<String, Object> m;
        public final String kind, lang, sig, etext, file, code, source, key, ckey, id;
        Card(Map<String, Object> m, String kind, String lang, String sig, String etext, String file, String code, String source, String key, String ckey) {
            this.m = m; this.kind = kind; this.lang = lang; this.sig = sig; this.etext = etext; this.file = file; this.code = code; this.source = source;
            this.key = key; this.ckey = ckey; this.id = idOf(kind, key);
        }
    }

    static boolean in(String[] a, String v) { for (String x : a) if (x.equals(v)) return true; return false; }
    public static boolean mayWrite(String app) { return app != null && in(WRITERS, app); }

    /**
     * The card an app sent, checked and cleaned: Core sets id, app (the caller Android reported), at, count and first; anything
     * outside the card shape is dropped. Throws IllegalArgumentException with the reason when the card is refused.
     */
    @SuppressWarnings("unchecked")
    public static Card check(String json, String app, long now) {
        if (json == null) throw new IllegalArgumentException("no card");
        if (json.getBytes(StandardCharsets.UTF_8).length > MAX_CARD) throw new IllegalArgumentException("card over " + MAX_CARD + " bytes");
        Object v;
        try { v = Json.parse(json); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("not JSON: " + e.getMessage()); }
        if (!(v instanceof Map)) throw new IllegalArgumentException("a card is a JSON object");
        Map<String, Object> in = (Map<String, Object>) v;
        String kind = str(in, "kind", 16, "fix");
        if (!in(KINDS, kind)) throw new IllegalArgumentException("kind must be fix or lesson");
        boolean lesson = "lesson".equals(kind);
        String tier = str(in, "tier", 16, lesson ? "failed" : "proven");
        if (lesson ? !"failed".equals(tier) : !in(TIERS, tier)) throw new IllegalArgumentException(lesson ? "a lesson's tier is failed" : "tier must be proven or verified");
        String lang = str(in, "lang", 16, "").toLowerCase(Locale.ROOT);
        if (!lang.matches("[a-z0-9+#-]{1,16}")) throw new IllegalArgumentException("lang is missing or not a language name");
        Object eo = in.get("error");
        if (!(eo instanceof Map)) throw new IllegalArgumentException("error { signature, text } is missing");
        Map<String, Object> err = (Map<String, Object>) eo;
        String sig = oneLine(str(err, "signature", MAX_SIG, ""));
        if (sig.isEmpty()) throw new IllegalArgumentException("error.signature is missing");
        String etext = str(err, "text", MAX_ETEXT, "");
        String wrong = str(in, "wrong", MAX_CODE, "");
        /* a fix's changed text is "fixed"; a lesson's is "tried", and a lesson that changed nothing teaches nothing */
        String changed = str(in, lesson ? "tried" : "fixed", MAX_CODE, "");
        if (changed.trim().isEmpty()) throw new IllegalArgumentException(lesson ? "tried is missing" : "fixed is missing");
        if (lesson && normCode(changed).equals(normCode(wrong))) throw new IllegalArgumentException("tried is the same as wrong: nothing was changed");
        String outcome = lesson ? str(in, "outcome", 16, "") : "";
        if (lesson && !in(OUTCOMES, outcome)) throw new IllegalArgumentException("outcome must be output, crash, build or timeout");
        String file = str(in, "file", MAX_FILE, "");
        String source = str(in, "source", 16, "user");
        if (!in(SOURCES, source)) throw new IllegalArgumentException("source must be generator, diagnose, code or user");

        Map<String, Object> m = new LinkedHashMap<String, Object>();
        String ckey = key(lang, sig, changed), key = lesson ? "lesson\n" + ckey + "\n" + sha(normCode(wrong)) : ckey;
        m.put("id", idOf(kind, key)); m.put("kind", kind); m.put("tier", tier); m.put("lang", lang);
        Map<String, Object> e2 = new LinkedHashMap<String, Object>(); e2.put("signature", sig); e2.put("text", etext); m.put("error", e2);
        m.put("wrong", wrong); m.put(lesson ? "tried" : "fixed", changed); m.put("file", file);
        if (lesson) { m.put("outcome", outcome); m.put("by", oneLine(str(in, "by", MAX_BY, ""))); m.put("view", str(in, "view", MAX_VIEW, "")); }
        m.put("line", count(in.get("line"), "line"));
        m.put("lines", lines(in.get("lines")));
        Map<String, Object> t2 = new LinkedHashMap<String, Object>();
        Object to = in.get("test");
        if (to != null && !(to instanceof Map)) throw new IllegalArgumentException("test must be { cmd, hash }");
        Map<String, Object> test = to == null ? new LinkedHashMap<String, Object>() : (Map<String, Object>) to;
        t2.put("cmd", str(test, "cmd", MAX_CMD, "")); t2.put("hash", str(test, "hash", MAX_HASH, "")); m.put("test", t2);
        m.put("tools", tools(in.get("tools")));
        m.put("icm", icm(in.get("icm"), kind, lang, sig, file, source, (Map<String, Object>) m.get("tools"), t2));
        m.put("source", source); m.put("app", app == null ? "" : app); m.put("at", (double) now);
        m.put("count", 1.0); m.put("first", (double) now);
        if (Json.json(m).getBytes(StandardCharsets.UTF_8).length > MAX_CARD)
            throw new IllegalArgumentException("normalized card over " + MAX_CARD + " bytes");
        return new Card(m, kind, lang, sig, etext, file, wrong + "\n" + changed, source, key, ckey);
    }

    /**
     * 2026-11-17: every card in Core follows the one ICM policy (Intent, Context, Method), whichever app wrote it. An app's
     * own icm lines are kept (one line each, bounded); what is missing Core writes from the card itself, so a router or a
     * model reading the library always finds the three parts.
     */
    @SuppressWarnings("unchecked")
    static Map<String, Object> icm(Object o, String kind, String lang, String sig, String file, String source, Map<String, Object> tools, Map<String, Object> test) {
        Map<String, Object> in = o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<String, Object>();
        Object rep = tools == null ? null : tools.get("repair");
        String cmd = test == null || test.get("cmd") == null ? "" : String.valueOf(test.get("cmd"));
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        out.put("intent", line(in.get("intent"), 300, "Fix a " + lang + " program that fails with: " + sig));
        out.put("context", line(in.get("context"), 600, lang + (file.isEmpty() ? "" : ", " + file) + (cmd.isEmpty() ? "" : ", tested by: " + cmd)));
        out.put("method", line(in.get("method"), 600, "lesson".equals(kind) ? "a change that was tried and failed in the Sandbox; do not repeat it"
            : (rep == null ? "fix from " + source : String.valueOf(rep)) + "; proven when the test passes in the Sandbox"));
        return out;
    }
    private static String line(Object v, int max, String dflt) {
        String s = v instanceof String ? oneLine((String) v).trim() : "";
        if (s.isEmpty()) s = oneLine(dflt).trim();
        return s.length() > max ? s.substring(0, max) : s;
    }

    /** The same card: the same language, the same error signature and the same fixed text (line ends and trailing spaces aside). */
    public static String key(String lang, String sig, String fixed) { return lang + "\n" + oneLine(sig) + "\n" + sha(normCode(fixed)); }
    /** An id that follows from the key, so two apps queueing the same card offline end with the same id in Core (F- fix, T- lesson). */
    public static String idOf(String kind, String key) { return ("lesson".equals(kind) ? "T-" : "F-") + sha(key).substring(0, 16); }

    /**
     * old stays the same card (its id, its first time); the newer card's text wins (it is the newest wording of the same fix);
     * count goes up by one, because the same fix was found again (for a lesson: the same change failed again).
     */
    public static Map<String, Object> merge(Map<String, Object> old, Map<String, Object> newer) {
        Map<String, Object> m = new LinkedHashMap<String, Object>(newer);
        m.put("id", old.get("id"));
        m.put("count", num(old.get("count"), 1) + 1);
        m.put("first", old.containsKey("first") ? old.get("first") : old.get("at"));
        if (old.get("knowledgeId") != null) m.put("knowledgeId", old.get("knowledgeId"));
        return m;
    }

    /* ---------- fields ---------- */

    private static String str(Map<String, Object> o, String k, int max, String dflt) {
        Object v = o.get(k);
        if (v == null) return dflt;
        if (!(v instanceof String)) throw new IllegalArgumentException(k + " must be text");
        String s = (String) v;
        if (s.length() > max) throw new IllegalArgumentException(k + " is longer than " + max);
        return s;
    }
    private static double count(Object v, String k) {
        if (v == null) return 0;
        if (!(v instanceof Number) || ((Number) v).doubleValue() < 0 || ((Number) v).doubleValue() != Math.rint(((Number) v).doubleValue()))
            throw new IllegalArgumentException(k + " must be a whole number");
        return ((Number) v).doubleValue();
    }
    /* lines: a count, a range text ("12-30"), or a list of line numbers; the contract leaves the form to the writer */
    @SuppressWarnings("unchecked")
    private static Object lines(Object v) {
        if (v == null) return 0.0;
        if (v instanceof Number) return count(v, "lines");
        if (v instanceof String) { if (((String) v).length() > 64) throw new IllegalArgumentException("lines is longer than 64"); return v; }
        if (v instanceof List) {
            List<Object> l = (List<Object>) v;
            if (l.size() > MAX_LINES) throw new IllegalArgumentException("lines has more than " + MAX_LINES + " entries");
            List<Object> out = new ArrayList<Object>();
            for (Object x : l) out.add(count(x, "lines[]"));
            return out;
        }
        throw new IllegalArgumentException("lines must be a number, a text or a list of numbers");
    }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> tools(Object v) {
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        if (v == null) return out;
        if (!(v instanceof Map)) throw new IllegalArgumentException("tools must be { name: version }");
        Map<String, Object> m = (Map<String, Object>) v;
        if (m.size() > MAX_TOOLS) throw new IllegalArgumentException("more than " + MAX_TOOLS + " tools");
        for (Map.Entry<String, Object> e : m.entrySet()) {
            if (!(e.getValue() instanceof String) || e.getKey().length() > MAX_TOOL || ((String) e.getValue()).length() > MAX_TOOL)
                throw new IllegalArgumentException("tools: name and version are short texts");
            out.put(e.getKey(), e.getValue());
        }
        return out;
    }
    public static double num(Object v, double dflt) { return v instanceof Number ? ((Number) v).doubleValue() : dflt; }

    /** one line, single spaces: a signature copied with different wrapping is the same signature */
    public static String oneLine(String s) { return s == null ? "" : s.trim().replaceAll("\\s+", " "); }
    /** code compared without \r, trailing spaces or blank lines at either end (editors and copies change only those) */
    public static String normCode(String s) {
        String[] ls = (s == null ? "" : s).replace("\r\n", "\n").replace('\r', '\n').split("\n", -1);
        StringBuilder b = new StringBuilder();
        for (String l : ls) b.append(l.replaceAll("[ \\t]+$", "")).append('\n');
        return b.toString().replaceAll("^\\n+", "").replaceAll("\\n+$", "");
    }
    public static String sha(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : d) b.append(String.format(Locale.ROOT, "%02x", x & 0xff));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
