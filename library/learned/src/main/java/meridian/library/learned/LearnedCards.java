package meridian.library.learned;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.LongSupplier;

import meridian.bus.ports.Namespace;
import meridian.core.secrets.SecretScan;
import meridian.kernel.db.Db;
import meridian.kernel.json.Json;
import meridian.kernel.text.Text;
import meridian.kernel.trust.Trust;
import meridian.library.learngate.LearnGate;
import meridian.library.mind.Mind;

/**
 * The learned cards (namespace learned.c) in the Mind's database (table kv): the apps keep using the data API (get, put,
 * del, list, add, since, putif, clear: Namespace, the same answers as any namespace), and Core
 *   refuses a card that carries a secret (SecretScan, the family's one list; a ledger record names the kinds, never the
 *       value), and a NullCloud research card that is not corroborated (LearnGate)
 *   keeps every card searchable (learned_fts: title, intent and method) for its part of Core's one search
 * The old Core Library (its learned.c half; its fix-library half is library/fixes).
 */
public final class LearnedCards {
    public static final String NS = "learned.c";

    /** the Trust Ledger: event learn.card.gate */
    public interface Ledger { void record(String event, String actor, String subject, String decision, String reason); }

    private final Db db; private final Namespace ns;

    public LearnedCards(Db db, LongSupplier tick, Ledger ledger, Runnable changed) {
        this.db = db;
        db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS learned_fts USING fts5(title, text, k UNINDEXED, tokenize='unicode61 remove_diacritics 2')");
        this.ns = new Namespace(db, "kv", tick, (n, v) -> NS.equals(n) ? gate(v, ledger) : null, (n, k, v) -> { if (NS.equals(n)) { index(k, v); if (changed != null) changed.run(); } });
    }

    /** the data API's store for the namespaces Core keeps here */
    public Namespace store() { return ns; }
    public static boolean owns(String n) { return NS.equals(n); }

    /** an app's own "verified" is SOURCE (Core holds no evidence for it), never VERIFIED */
    public static String trust(String tier) { return "verified".equals(tier) ? "SOURCE" : "UNVERIFIED"; }

    /** null to accept, else why the card is refused */
    @SuppressWarnings("unchecked")
    static String gate(String value, Ledger ledger) {
        if (value == null) return null;
        Map<String, Object> card;
        try { Object o = Json.parse(value); if (!(o instanceof Map)) throw new IllegalArgumentException(); card = (Map<String, Object>) o; }
        catch (RuntimeException e) { return "Core Learn Gate refused malformed candidate"; }
        String title = card.get("title") instanceof String ? (String) card.get("title") : "learned card";
        List<String> found = SecretScan.scanValues(card);
        if (!found.isEmpty()) {
            String kinds = String.join(", ", found);
            if (ledger != null) ledger.record("learn.card.gate", "core", title, "held/rejected", "secret in the card (" + kinds + ")");
            return "Core Learn Gate: the card holds a secret (" + kinds + "); mask it first";
        }
        Object from = card.get("from");
        if (!"nullcloud:learn".equals(from) && !"nullcloud:read".equals(from) && !card.containsKey("qa")) return null;
        LearnGate.Decision d = LearnGate.check(value);
        if (ledger != null) ledger.record("learn.card.gate", "core", title, d.allow ? "accepted" : "held/rejected", LearnGate.ledgerReason(d));
        return d.allow ? null : "Core Learn Gate: " + d.reason + " (independent domains: " + d.independentDomains + ")";
    }

    /** a card is searchable by its title, what it is for and its method; a deleted card leaves the index */
    @SuppressWarnings("unchecked")
    void index(String k, String v) {
        db.exec("DELETE FROM learned_fts WHERE k=?", k);
        if (v == null) return;
        Map<String, Object> c;
        try { Object o = Json.parse(v); if (!(o instanceof Map)) return; c = (Map<String, Object>) o; } catch (RuntimeException e) { return; }
        if (Boolean.TRUE.equals(c.get("deleted"))) return;
        String title = str(c.get("title")), body = (str(c.get("intent")) + "\n" + str(c.get("method"))).trim();
        if (title.isEmpty() && body.isEmpty()) return;
        db.exec("INSERT INTO learned_fts (title, text, k) VALUES (?,?,?)", title, body, k);
    }
    static String str(Object o) { return o instanceof String ? (String) o : ""; }

    /** the newest learned cards for the mirror (section learned) */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> mirror(int maxRows) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : db.rows("SELECT k, v FROM kv WHERE ns=? ORDER BY t DESC LIMIT ?", NS, (long) maxRows)) {
            if (r.get("v") == null) continue;
            Map<String, Object> c;
            try { Object o = Json.parse(String.valueOf(r.get("v"))); if (!(o instanceof Map)) continue; c = (Map<String, Object>) o; } catch (RuntimeException e) { continue; }
            if (Boolean.TRUE.equals(c.get("deleted"))) continue;
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("id", String.valueOf(r.get("k"))); o.put("kind", "learned"); o.put("title", str(c.get("title")));
            o.put("body", (str(c.get("intent")) + "\n" + str(c.get("method"))).trim()); o.put("trust", trust(str(c.get("tier")))); o.put("app", str(c.get("from")));
            out.add(o);
        }
        return out;
    }

    /** The learned cards' part of Core's one search (mind.query), scored on the Mind's scale. kinds null: every kind. */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> hits(Mind mind, String q, int limit, Set<String> kinds) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (kinds != null && !kinds.contains("learned")) return out;
        String match = Mind.ftsQuery(Text.tokens(q == null ? "" : q), 24);
        if (match.isEmpty()) return out;
        for (Map<String, Object> r : db.rows("SELECT f.k AS k, f.title AS title, f.text AS text, -bm25(learned_fts, 3.0, 1.0) AS bm, kv.v AS v FROM learned_fts f"
                + " JOIN kv ON kv.ns=? AND kv.k=f.k WHERE learned_fts MATCH ? ORDER BY bm25(learned_fts, 3.0, 1.0) LIMIT ?", NS, match, (long) limit * 2)) {
            String k = String.valueOf(r.get("k")), tier = "";
            try { Object o = Json.parse(String.valueOf(r.get("v"))); if (o instanceof Map) tier = str(((Map<String, Object>) o).get("tier")); } catch (RuntimeException ignored) { }
            String tr = trust(tier);
            double bm = ((Number) r.get("bm")).doubleValue(), use = mind.armMean("use:" + k);
            Map<String, Object> h = new LinkedHashMap<>();
            h.put("id", k); h.put("kind", "learned"); h.put("title", str(r.get("title"))); h.put("text", Mind.clip(str(r.get("text")), 1200));
            h.put("trust", tr); h.put("url", "");
            h.put("score", Mind.round(bm * (1 + 0.15 * Trust.of(tr).ordinal()) * (0.5 + use)));
            h.put("why", "bm25 " + Mind.round(bm) + " · learned · " + (tier.isEmpty() ? "not reviewed" : "the app says " + tier + ", Core holds no evidence"));
            out.add(h);
        }
        return out;
    }
}
