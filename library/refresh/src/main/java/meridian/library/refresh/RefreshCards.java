package meridian.library.refresh;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import meridian.kernel.json.Json;

/**
 * What is new reaches Aurora and the maintenance helpers by itself, on every update and every start of Core: Meridian's
 * release history (meridian-docs/releases.json) and Aurora's manual (meridian-docs/manual.json), shipped in Core as
 * resources of this station, become context cards in Core's Mind under stable ids, one per release (meridian-rel-<v>), one
 * "what's new" (the newest three) and one per manual entry (meridian-man-*). A card whose text did not change is not
 * written again (print); one no longer in the history is retired (gone). The old Core Refresh's rules, over parsed JSON.
 */
public final class RefreshCards {
    private RefreshCards() { }

    public static final String OWNER = "aurora", PREFIX = "meridian-rel-", NEWS = "meridian-whats-new", MANUAL = "meridian-man-";
    public static final int MAX_BODY = 3000;

    /** one card: stable id, title, body, url */
    public static final class Card {
        public final String id, title, body, url;
        Card(String id, String title, String body, String url) { this.id = id; this.title = title; this.body = body; this.url = url; }
    }

    public static boolean due(long refreshedFor, long current) { return current > 0 && refreshedFor != current; }

    /** a stable id for a release: meridian-rel-3-0-1-4 */
    public static String releaseId(String version) {
        String v = String.valueOf(version == null ? "" : version).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        return v.isEmpty() ? null : (PREFIX + v).substring(0, Math.min(64, PREFIX.length() + v.length()));
    }

    /** the notes' markdown as plain words: no bold, no code marks, links as their text */
    public static String plain(String md) {
        return String.valueOf(md == null ? "" : md).replaceAll("\\*\\*|__|`", "").replaceAll("\\[([^\\]]+)\\]\\([^)]*\\)", "$1").replaceAll("\\s+", " ").trim();
    }

    static String str(Object o) { return o instanceof String ? (String) o : ""; }
    @SuppressWarnings("unchecked") static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : null; }
    @SuppressWarnings("unchecked") static List<Object> list(Object o) { return o instanceof List ? (List<Object>) o : null; }

    /** the cards of a release history (newest first): one per release that has words, then "what's new" (the newest n) */
    public static List<Card> cards(List<Object> releases, int newest) {
        List<Card> out = new ArrayList<>();
        if (releases == null) return out;
        Set<String> seen = new HashSet<>();
        StringBuilder news = new StringBuilder();
        int inNews = 0;
        for (Object ro : releases) {
            Map<String, Object> r = map(ro);
            if (r == null) continue;
            String version = str(r.get("version")).trim(), id = releaseId(version);
            if (id == null || !seen.add(id)) continue;
            /* the release's notes; a release without notes has its site lines, its highlights or its commit lines */
            List<Object> notes = list(r.get("notes"));
            for (String k : new String[] { "site", "highlights", "commits" }) if (notes == null || notes.isEmpty()) notes = list(r.get(k));
            StringBuilder b = new StringBuilder();
            String date = str(r.get("date"));
            b.append("Meridian Family ").append(version).append(date.isEmpty() ? "" : " (" + date + ")").append(". ");
            int n = 0;
            for (Object xo : notes == null ? Collections.emptyList() : notes) {
                Map<String, Object> x = map(xo);
                String t = plain(x == null ? (xo instanceof String ? (String) xo : "") : str(x.get("text")));
                if (t.isEmpty()) continue;
                String g = x == null ? "" : plain(str(x.get("group")));
                b.append(g.isEmpty() ? "" : g + ": ").append(t).append(t.endsWith(".") ? " " : ". ");
                n++;
            }
            if (n == 0) continue;
            String body = clip(b.toString().trim(), MAX_BODY);
            out.add(new Card(id, "Meridian " + version + ": what this release brought", body, "meridian:release/" + version));
            if (inNews < newest) { news.append(clip(body, 900)).append("\n"); inNews++; }
        }
        if (inNews > 0) out.add(new Card(NEWS, "What's new in Meridian (the latest " + inNews + " releases)", news.toString().trim(), "meridian:whats-new"));
        return out;
    }

    /** the manual's cards ({cards:[{id,title,body,url}]}): only ids under meridian-man-, each once, body clipped */
    public static List<Card> manual(Map<String, Object> doc) {
        List<Card> out = new ArrayList<>();
        List<Object> a = doc == null ? null : list(doc.get("cards"));
        Set<String> seen = new HashSet<>();
        for (Object xo : a == null ? Collections.emptyList() : a) {
            Map<String, Object> x = map(xo);
            if (x == null) continue;
            String id = str(x.get("id")), title = str(x.get("title")).trim(), body = str(x.get("body")).trim();
            if (!id.startsWith(MANUAL) || id.length() > 64 || title.isEmpty() || body.isEmpty() || !seen.add(id)) continue;
            out.add(new Card(id, title, clip(body, MAX_BODY), x.get("url") instanceof String ? (String) x.get("url") : "meridian:manual"));
        }
        return out;
    }

    /** the ids written before that this history no longer has: they are retired */
    public static List<String> gone(Set<String> before, List<Card> now) {
        Set<String> keep = new HashSet<>();
        for (Card c : now) keep.add(c.id);
        List<String> out = new ArrayList<>();
        for (String id : before) if (!keep.contains(id)) out.add(id);
        Collections.sort(out);
        return out;
    }

    /** a short fingerprint of a card's text: a card that did not change is not written (nor ledgered) again */
    public static String print(Card c) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest((c.title + "\n" + c.body + "\n" + c.url).getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder(); for (int i = 0; i < 8; i++) s.append(String.format(Locale.ROOT, "%02x", h[i]));
            return s.toString();
        } catch (Exception e) { return String.valueOf((c.title + c.body + c.url).hashCode()); }
    }

    static String clip(String s, int n) { return s.length() <= n ? s : s.substring(0, n - 1).trim() + "…"; }

    /** the history this station ships (empty when missing) */
    @SuppressWarnings("unchecked")
    public static List<Object> history() {
        String s = resource("releases.json");
        if (s == null) return new ArrayList<>();
        Object o = Json.parse(s);
        return o instanceof List ? (List<Object>) o : o instanceof Map ? list(((Map<String, Object>) o).get("releases")) : new ArrayList<>();
    }
    /** the manual this station ships, or null */
    public static Map<String, Object> manualDoc() { String s = resource("manual.json"); return s == null ? null : map(Json.parse(s)); }

    static String resource(String name) {
        try (java.io.InputStream in = RefreshCards.class.getResourceAsStream("/meridian-docs/" + name)) {
            if (in == null) return null;
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[1 << 15]; for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            return new String(b.toByteArray(), StandardCharsets.UTF_8);
        } catch (java.io.IOException e) { return null; }
    }
}
