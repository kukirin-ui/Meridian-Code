package meridian.bus.ports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.LongSupplier;

import meridian.kernel.db.Db;
import meridian.kernel.json.Json;

/**
 * A plain namespace of the family's data API: get, put, del, list, add, since, putif, clear over rows (ns, k, v, t). One
 * implementation for every place that keeps such rows: Core's port database (family-data.db, table data) and the namespaces
 * Core keeps in the Mind's database (learned.c, table kv), so a since cursor or a putif means the same everywhere.
 *
 * Row times come from tick (never smaller than the one before: FamilyDataProvider.tick), so "since" cursors stay valid.
 * A gate may refuse a value before it is written; every row that changes is reported (v null: the row is gone).
 */
public final class Namespace {
    public static final int KEEP = 100, SINCE_BUDGET = 200000, SINCE_ROWS = 500;

    /** null to accept the value, or why it is refused (the answer's err) */
    public interface Gate { String check(String ns, String v); }
    /** a row that changed: v is the new value, null when the row is gone */
    public interface Change { void row(String ns, String k, String v); }

    private final Db db; private final String table; private final LongSupplier tick; private final Gate gate; private final Change change;
    private final Random rnd = new Random();

    public Namespace(Db db, String table, LongSupplier tick, Gate gate, Change change) {
        if (!table.matches("[a-z_]+")) throw new IllegalArgumentException("table");
        this.db = db; this.table = table; this.tick = tick; this.gate = gate; this.change = change;
        db.exec("CREATE TABLE IF NOT EXISTS " + table + " (ns TEXT NOT NULL, k TEXT NOT NULL, v TEXT, t INTEGER NOT NULL, PRIMARY KEY (ns, k))");
    }

    private void changed(String ns, String k, String v) { if (change != null) change.row(ns, k, v); }
    private String refused(String ns, String v) { return gate == null ? null : gate.check(ns, v); }
    private static long whole(Object o) { return o instanceof Number ? ((Number) o).longValue() : 0; }

    /**
     * One call. The answer: v, k, t (strings), ok, conflict (true), err; and "changed" true when a row was written or
     * removed (the caller tells the apps watching the namespace).
     */
    public Map<String, Object> call(String method, String ns, String k, String v, String t) throws Exception {
        Map<String, Object> out = new LinkedHashMap<>();
        if (ns == null || ns.isEmpty() || ns.length() > 64) { out.put("err", "namespace"); return out; }
        if ("get".equals(method)) {
            List<Map<String, Object>> r = db.rows("SELECT v FROM " + table + " WHERE ns=? AND k=?", ns, k == null ? "" : k);
            if (!r.isEmpty() && r.get(0).get("v") != null) out.put("v", String.valueOf(r.get(0).get("v")));
        } else if ("put".equals(method) && k != null) {
            String why = refused(ns, v); if (why != null) { out.put("err", why); return out; }
            db.exec("INSERT OR REPLACE INTO " + table + " (ns, k, v, t) VALUES (?,?,?,?)", ns, k, v, tick.getAsLong());
            out.put("ok", true); out.put("changed", true); changed(ns, k, v);
        } else if ("del".equals(method) && k != null) {
            db.exec("DELETE FROM " + table + " WHERE ns=? AND k=?", ns, k);
            out.put("ok", true); out.put("changed", true); changed(ns, k, null);
        } else if ("list".equals(method)) {
            Map<String, Object> o = new LinkedHashMap<>();
            for (Map<String, Object> r : db.rows("SELECT k, v FROM " + table + " WHERE ns=? ORDER BY t DESC", ns)) o.put(String.valueOf(r.get("k")), r.get("v") == null ? null : String.valueOf(r.get("v")));
            out.put("v", Json.json(o));
        } else if ("add".equals(method)) {
            String why = refused(ns, v); if (why != null) { out.put("err", why); return out; }
            long now = tick.getAsLong();
            String key = now + "-" + Integer.toHexString(rnd.nextInt(0xffff));
            db.tx(() -> {
                db.exec("INSERT INTO " + table + " (ns, k, v, t) VALUES (?,?,?,?)", ns, key, v, now);
                for (Map<String, Object> r : db.rows("SELECT k FROM " + table + " WHERE ns=? AND k NOT IN (SELECT k FROM " + table + " WHERE ns=? ORDER BY t DESC LIMIT " + KEEP + ")", ns, ns)) {
                    db.exec("DELETE FROM " + table + " WHERE ns=? AND k=?", ns, r.get("k")); changed(ns, String.valueOf(r.get("k")), null);
                }
                return null;
            });
            out.put("k", key); out.put("changed", true); changed(ns, key, v);
        } else if ("since".equals(method)) {
            out.put("v", since(ns, k));
        } else if ("putif".equals(method) && k != null) {
            long want; try { want = Long.parseLong(t); } catch (RuntimeException e) { want = -1; }
            final long w = want;
            Map<String, Object> got = db.tx(() -> {
                Map<String, Object> o = new LinkedHashMap<>();
                List<Map<String, Object>> r = db.rows("SELECT v, t FROM " + table + " WHERE ns=? AND k=?", ns, k);
                long ct = r.isEmpty() ? 0 : whole(r.get(0).get("t"));
                if (ct != w) {
                    o.put("conflict", true);
                    if (!r.isEmpty() && r.get(0).get("v") != null) o.put("v", String.valueOf(r.get(0).get("v")));
                    o.put("t", String.valueOf(ct));
                    return o;
                }
                String why = refused(ns, v); if (why != null) { o.put("err", why); return o; }
                long nt = tick.getAsLong();
                db.exec("INSERT OR REPLACE INTO " + table + " (ns, k, v, t) VALUES (?,?,?,?)", ns, k, v, nt);
                o.put("ok", true); o.put("t", String.valueOf(nt)); o.put("changed", true);
                return o;
            });
            out.putAll(got);
            if (Boolean.TRUE.equals(got.get("changed"))) changed(ns, k, v);
        } else if ("clear".equals(method)) {
            List<Map<String, Object>> gone = db.rows("SELECT k FROM " + table + " WHERE ns=?", ns);
            db.exec("DELETE FROM " + table + " WHERE ns=?", ns);
            for (Map<String, Object> r : gone) changed(ns, String.valueOf(r.get("k")), null);
            out.put("ok", true); out.put("changed", true);
        } else out.put("err", "method");
        return out;
    }

    /** Rows written after the cursor ("t|key"), oldest first: {rows, next, more}, under a size budget (one Binder answer). */
    String since(String ns, String k) {
        long st = 0; String sk = "";
        if (k != null && k.length() > 0) {
            int bar = k.indexOf('|');
            try { st = Long.parseLong(bar < 0 ? k : k.substring(0, bar)); } catch (NumberFormatException e) { st = 0; }
            sk = bar < 0 ? "" : k.substring(bar + 1);
        }
        List<Object> rows = new ArrayList<>(); boolean more = false; long lt = st; String lk = sk;
        int held = 0;   /* bytes of the rows taken so far, with their commas: each row is written out once, not the whole answer again for every row */
        for (Map<String, Object> r : db.rows("SELECT k, v, t FROM " + table + " WHERE ns=? AND (t>? OR (t=? AND k>?)) ORDER BY t, k LIMIT " + (SINCE_ROWS + 1), ns, st, st, sk)) {
            if (rows.size() >= SINCE_ROWS) { more = true; break; }
            String ck = String.valueOf(r.get("k")), cv = r.get("v") == null ? null : String.valueOf(r.get("v")); long ct = whole(r.get("t"));
            Map<String, Object> row = new LinkedHashMap<>(); row.put("k", ck); row.put("v", cv); row.put("t", ct);
            Map<String, Object> candidate = new LinkedHashMap<>();
            candidate.put("rows", new ArrayList<>()); candidate.put("next", ct + "|" + ck); candidate.put("more", true);
            int own = utf8(Json.json(row)) + (rows.isEmpty() ? 0 : 1);
            int bytes = utf8(Json.json(candidate)) + held + own;
            if (bytes > SINCE_BUDGET) {
                if (rows.isEmpty()) {
                    Map<String, Object> refused = new LinkedHashMap<>();
                    refused.put("rows", rows); refused.put("next", st + "|" + sk); refused.put("more", false);
                    refused.put("err", "row exceeds " + SINCE_BUDGET + "-byte since budget; use get for the individual row");
                    return Json.json(refused);
                }
                more = true;
                break;
            }
            rows.add(row); held += own; lt = ct; lk = ck;
        }
        Map<String, Object> o = new LinkedHashMap<>(); o.put("rows", rows); o.put("next", lt + "|" + lk); o.put("more", more);
        return Json.json(o);
    }

    private static int utf8(String s) { return s.getBytes(java.nio.charset.StandardCharsets.UTF_8).length; }

    /** every entry of a namespace: key and value (Core's own code) */
    public Map<String, String> entries(String ns) {
        Map<String, String> out = new java.util.LinkedHashMap<>();
        for (Map<String, Object> r : db.rows("SELECT k, v FROM " + table + " WHERE ns=?", ns)) if (r.get("v") != null) out.put(String.valueOf(r.get("k")), String.valueOf(r.get("v")));
        return out;
    }

    /** every value of a namespace (Core's own code: the daily look at the learned cards) */
    public List<String> values(String ns) {
        List<String> out = new ArrayList<>();
        for (Map<String, Object> r : db.rows("SELECT v FROM " + table + " WHERE ns=?", ns)) if (r.get("v") != null) out.add(String.valueOf(r.get("v")));
        return out;
    }
}
