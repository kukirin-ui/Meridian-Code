// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/CoreLearnGate.java, whole file (lines 1-125)
package com.meridian.core.mind;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Core-owned final gate for NullCloud Learn card promotion.
 * NullCloud is a preparatory filter; Core derives provenance itself from the card URLs.
 * Two hostnames that resolve to the same registrable domain count as one source.
 * Source agreement is evidence, never truth verification.
 */
final class CoreLearnGate {
    private CoreLearnGate() {}

    static final class Decision {
        final boolean allow;
        final String reason;
        final int independentDomains;
        Decision(boolean allow, String reason, int n) { this.allow = allow; this.reason = reason; this.independentDomains = n; }
    }

    static Decision check(String raw) {
        if (raw == null || raw.length() > 12000) return deny("missing or oversized learned card", 0);
        final JSONObject c;
        try { c = new JSONObject(raw); } catch (Throwable e) { return deny("invalid card JSON", 0); }
        String from = c.optString("from", "");
        if (!"nullcloud:learn".equals(from) && !"nullcloud:read".equals(from)) return new Decision(true, "not a NullCloud research promotion", 0);
        String title = c.optString("title", "").trim();
        String intent = c.optString("intent", "").trim();
        String context = c.optString("context", "").trim();
        String method = c.optString("method", "").trim();
        if (title.length() < 4 || intent.length() < 8 || method.length() < 12 || context.length() < 4)
            return deny("required ICM fields are incomplete", 0);
        String combined = title + "\n" + intent + "\n" + context + "\n" + method;
        if (containsSensitive(combined)) return deny("privacy/secret pattern detected", 0);
        /* 3.0.30 a card of questions and answers: 3 to 5, each answer the source's own sentence, found word for word in the
           excerpt the card carries (its context); a question that is not a question, or an answer the excerpt does not hold,
           keeps the card out. This checks that the card says what its source says, not that the source is right. */
        if (c.has("qa") || "nullcloud:read".equals(from)) {
            String why = qaProblem(c);
            if (why != null) return deny(why, 0);
        }
        JSONArray sources = c.optJSONArray("sources");
        if ("nullcloud:read".equals(from)) {
            /* one page read: its source is the page (or text the owner pasted); never more than a SOURCE card */
            int n = 0;
            for (int i = 0; sources != null && i < sources.length() && i < 20; i++) if (registrable(sources.optString(i, "")) != null) n++;
            if (n == 0 && !method.contains("text the owner pasted")) return deny("a read card names its page or says the owner pasted the text", 0);
            return new Decision(true, "questions and answers match the source excerpt; SOURCE, not VERIFIED", n);
        }
        if (sources == null || sources.length() < 2) return deny("two independent source domains required", 0);
        Set<String> domains = new LinkedHashSet<>();
        for (int i = 0; i < sources.length() && i < 20; i++) {
            String url = sources.optString(i, "");
            String domain = registrable(url);
            if (domain != null) domains.add(domain);
        }
        if (domains.size() < 2) return deny("two independent registrable domains required; hostnames alone do not count", domains.size());
        return new Decision(true, "corroborated source candidate; not VERIFIED", domains.size());
    }

    static JSONObject ledger(Context ctx, String actor, String key, Decision d) {
        try {
            Mind.db(ctx);
            Mind.ledger("learn.card.gate", actor, key, d.allow ? "accepted" : "held/rejected",
                d.reason + "; independent-domain count=" + d.independentDomains + "; sources are not truth verification");
        } catch (Throwable ignored) { }
        return new JSONObject();
    }

    private static Decision deny(String why, int n) { return new Decision(false, why, n); }

    /** null when the card's questions and answers are well formed and every answer is in its excerpt, else why not */
    static String qaProblem(JSONObject c) {
        JSONArray qa = c.optJSONArray("qa");
        if (qa == null || qa.length() < 3 || qa.length() > 5) return "a card needs 3 to 5 questions and answers";
        String excerpt = norm(c.optString("context", ""));
        for (int i = 0; i < qa.length(); i++) {
            JSONObject x = qa.optJSONObject(i);
            if (x == null) return "question " + (i + 1) + " is not a question and an answer";
            String q = x.optString("q", "").trim(), a = x.optString("a", "").trim();
            if (q.length() < 8 || q.length() > 400 || !q.endsWith("?")) return "question " + (i + 1) + " is not a question";
            if (a.length() < 8 || a.length() > 600) return "answer " + (i + 1) + " is empty or too long";
            if (!excerpt.contains(norm(a))) return "answer " + (i + 1) + " is not in the source excerpt";
        }
        return null;
    }
    private static String norm(String s) { return s == null ? "" : s.replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT); }

    private static final java.util.regex.Pattern HOST = java.util.regex.Pattern.compile("^(?i)https?://(?:[^@/?#\\s]*@)?([^/?#:\\s\\[\\]]+)(?=[:/?#\\s]|$)");

    static String registrable(String raw) {
        try {
            /* 3.0.32: the host read by hand, not with URI.create, which throws on a space, | or [ ] later in the URL and so
               refused a good source */
            java.util.regex.Matcher m = HOST.matcher(raw.trim());
            if (!m.find()) return null;
            String host = m.group(1);
            if (host == null || host.length() > 253) return null;
            host = host.toLowerCase(Locale.ROOT);
            if (host.startsWith("www.")) host = host.substring(4);
            if (host.matches("[0-9.]+") || host.contains(":") || host.equals("localhost")) return null;
            String[] p = host.split("\\.");
            if (p.length < 2) return null;
            String suffix2 = p[p.length-2] + "." + p[p.length-1];
            int keep = 2;
            if (suffix2.matches("(co|com|net|org|gov|ac|edu)\\.[a-z]{2}")) keep = 3;
            if (p.length < keep) return null;
            StringBuilder b = new StringBuilder();
            for (int i = p.length-keep; i < p.length; i++) { if (b.length()>0) b.append('.'); b.append(p[i]); }
            return b.toString();
        } catch (Throwable e) { return null; }
    }

    private static boolean containsSensitive(String s) {
        String t = s.toLowerCase(Locale.ROOT);
        return t.matches("(?s).*\\b(password|passwd|secret|api[_ -]?key|access[_ -]?token|private[_ -]?key|bearer)\\b.*")
            || t.matches("(?s).*\\b\\d{3}-\\d{2}-\\d{4}\\b.*")
            || t.matches("(?s).*\\b\\d{16}\\b.*");
    }
}