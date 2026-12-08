package meridian.library.learngate;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * Core's last word on a card NullCloud learned or read. NullCloud filters first; Core decides, and derives the sources
 * from the card's own URLs. Two hostnames of one registrable domain are one source. Agreement of sources is evidence,
 * never proof: a card that passes is SOURCE, never VERIFIED.
 *
 *   nullcloud:learn   complete fields, no secrets, (questions: 3 to 5, every answer word for word in the excerpt),
 *                     two independent registrable domains
 *   nullcloud:read    the same fields and questions; its source is its page, or text the owner pasted
 *   anything else     not this gate's business
 *
 * The same decisions as the old Core (CoreLearnGate, 3.0.32). The card is read with the strict JSON reader; the old
 * org.json reader also took loose JSON (unquoted keys, single quotes), which no app writes.
 */
public final class LearnGate {
    private LearnGate() { }

    public static final int MAX_CARD = 12000;

    public static final class Decision {
        public final boolean allow; public final String reason; public final int independentDomains;
        Decision(boolean allow, String reason, int n) { this.allow = allow; this.reason = reason; this.independentDomains = n; }
    }

    @SuppressWarnings("unchecked")
    public static Decision check(String raw) {
        if (raw == null || raw.length() > MAX_CARD) return deny("missing or oversized learned card", 0);
        final Map<String, Object> c;
        try { Object o = Json.parse(raw); if (!(o instanceof Map)) return deny("invalid card JSON", 0); c = (Map<String, Object>) o; }
        catch (RuntimeException e) { return deny("invalid card JSON", 0); }
        String from = str(c.get("from"));
        if (!"nullcloud:learn".equals(from) && !"nullcloud:read".equals(from)) return new Decision(true, "not a NullCloud research promotion", 0);
        String title = str(c.get("title")).trim(), intent = str(c.get("intent")).trim(), context = str(c.get("context")).trim(), method = str(c.get("method")).trim();
        if (title.length() < 4 || intent.length() < 8 || method.length() < 12 || context.length() < 4) return deny("required ICM fields are incomplete", 0);
        if (containsSensitive(title + "\n" + intent + "\n" + context + "\n" + method)) return deny("privacy/secret pattern detected", 0);
        if (c.containsKey("qa") || "nullcloud:read".equals(from)) {
            String why = qaProblem(c);
            if (why != null) return deny(why, 0);
        }
        List<Object> sources = c.get("sources") instanceof List ? (List<Object>) c.get("sources") : null;
        if ("nullcloud:read".equals(from)) {
            int n = 0;
            for (int i = 0; sources != null && i < sources.size() && i < 20; i++) if (registrable(str(sources.get(i))) != null) n++;
            if (n == 0 && !method.contains("text the owner pasted")) return deny("a read card names its page or says the owner pasted the text", 0);
            return new Decision(true, "questions and answers match the source excerpt; SOURCE, not VERIFIED", n);
        }
        if (sources == null || sources.size() < 2) return deny("two independent source domains required", 0);
        Set<String> domains = new LinkedHashSet<>();
        for (int i = 0; i < sources.size() && i < 20; i++) { String d = registrable(str(sources.get(i))); if (d != null) domains.add(d); }
        if (domains.size() < 2) return deny("two independent registrable domains required; hostnames alone do not count", domains.size());
        return new Decision(true, "corroborated source candidate; not VERIFIED", domains.size());
    }

    /** the Trust Ledger's reason field for a decision */
    public static String ledgerReason(Decision d) { return d.reason + "; independent-domain count=" + d.independentDomains + "; sources are not truth verification"; }

    private static Decision deny(String why, int n) { return new Decision(false, why, n); }

    /** null when the card's questions and answers are well formed and every answer is in its excerpt, else why not */
    @SuppressWarnings("unchecked")
    static String qaProblem(Map<String, Object> c) {
        List<Object> qa = c.get("qa") instanceof List ? (List<Object>) c.get("qa") : null;
        if (qa == null || qa.size() < 3 || qa.size() > 5) return "a card needs 3 to 5 questions and answers";
        String excerpt = norm(str(c.get("context")));
        for (int i = 0; i < qa.size(); i++) {
            if (!(qa.get(i) instanceof Map)) return "question " + (i + 1) + " is not a question and an answer";
            Map<String, Object> x = (Map<String, Object>) qa.get(i);
            String q = str(x.get("q")).trim(), a = str(x.get("a")).trim();
            if (q.length() < 8 || q.length() > 400 || !q.endsWith("?")) return "question " + (i + 1) + " is not a question";
            if (a.length() < 8 || a.length() > 600) return "answer " + (i + 1) + " is empty or too long";
            if (!excerpt.contains(norm(a))) return "answer " + (i + 1) + " is not in the source excerpt";
        }
        return null;
    }

    private static String norm(String s) { return s == null ? "" : s.replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT); }

    private static final Pattern HOST = Pattern.compile("^(?i)https?://(?:[^@/?#\\s]*@)?([^/?#:\\s\\[\\]]+)(?=[:/?#\\s]|$)");

    /** the registrable domain of a URL (two labels, three under co/com/net/org/gov/ac/edu.xx), or null */
    public static String registrable(String raw) {
        if (raw == null) return null;
        Matcher m = HOST.matcher(raw.trim());
        if (!m.find()) return null;
        String host = m.group(1);
        if (host == null || host.length() > 253) return null;
        host = host.toLowerCase(Locale.ROOT);
        if (host.startsWith("www.")) host = host.substring(4);
        if (host.matches("[0-9.]+") || host.contains(":") || host.equals("localhost")) return null;
        String[] p = host.split("\\.");
        if (p.length < 2) return null;
        int keep = (p[p.length - 2] + "." + p[p.length - 1]).matches("(co|com|net|org|gov|ac|edu)\\.[a-z]{2}") ? 3 : 2;
        if (p.length < keep) return null;
        StringBuilder b = new StringBuilder();
        for (int i = p.length - keep; i < p.length; i++) { if (b.length() > 0) b.append('.'); b.append(p[i]); }
        return b.toString();
    }

    static boolean containsSensitive(String s) {
        String t = s.toLowerCase(Locale.ROOT);
        return t.matches("(?s).*\\b(password|passwd|secret|api[_ -]?key|access[_ -]?token|private[_ -]?key|bearer)\\b.*")
            || t.matches("(?s).*\\b\\d{3}-\\d{2}-\\d{4}\\b.*")
            || t.matches("(?s).*\\b\\d{16}\\b.*");
    }

    /** a JSON value as org.json's optString read it: absent or null "", a whole number without ".0" */
    static String str(Object o) {
        if (o == null) return "";
        if (o instanceof Double) { double d = (Double) o; return d == Math.rint(d) && Math.abs(d) < 1e15 ? Long.toString((long) d) : Double.toString(d); }
        return String.valueOf(o);
    }
}
