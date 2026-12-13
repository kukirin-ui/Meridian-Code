package meridian.library.mind;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import meridian.kernel.db.Db;

/**
 * Core's knowledge in four databases, each with its owner (2026-12-13), instead of one file for everything:
 *   learning   the episodes and the learned cards       (library/episodes, library/learned)        rank 1
 *   fixes      the fix library                           (library/fixes)                             rank 2
 *   knowledge  the Mind: documents, cards, arms, outcomes (library/mind)                              rank 3
 *   ledger     the Trust Ledger and the proofs           (core/ledger, core/constitution)            rank 4
 * The rank is the lock order (kernel/db Pool): a write may reach down the list (an episode's outcome teaches the Mind,
 * which records in the ledger), never up. A table no owner names stays with knowledge.
 *
 * copy() moves one database's tables out of the old single file (meridian-mind.db), once: the same schema, every row with
 * its rowid, the indexes, then a count per table that must match. The retired records are split by kind (episodes to
 * learning, the rest to knowledge).
 */
public final class Split {
    private Split() { }

    public static final String LEARNING = "learning", FIXES = "fixes", KNOWLEDGE = "knowledge", LEDGER = "ledger";
    /** in lock order */
    public static final String[] NAMES = { LEARNING, FIXES, KNOWLEDGE, LEDGER };
    public static final String OLD = "meridian-mind.db";

    static final Map<String, String> OWNER = new LinkedHashMap<>();
    static {
        for (String t : new String[] { "doc", "text_fts", "arm", "outcome", "meta" }) OWNER.put(t, KNOWLEDGE);
        for (String t : new String[] { "episode", "episode_fts", "kv", "learned_fts" }) OWNER.put(t, LEARNING);
        for (String t : new String[] { "lib_cards", "lib_fts" }) OWNER.put(t, FIXES);
        for (String t : new String[] { "trust", "proof" }) OWNER.put(t, LEDGER);
    }

    /** the lock order of a database (1 first) */
    public static int rank(String name) { for (int i = 0; i < NAMES.length; i++) if (NAMES[i].equals(name)) return i + 1; throw new IllegalArgumentException("no database " + name); }
    /** the database file of a name */
    public static String file(String name) { rank(name); return "meridian-" + name + ".db"; }

    /** the database a table lives in; retired is in two (split by kind) */
    public static boolean owns(String name, String table) {
        if ("retired".equals(table)) return KNOWLEDGE.equals(name) || LEARNING.equals(name);
        String o = OWNER.get(table);
        return name.equals(o == null ? KNOWLEDGE : o);
    }

    static String where(String name, String table) {
        if (!"retired".equals(table)) return "";
        return LEARNING.equals(name) ? " WHERE kind='episode'" : " WHERE kind<>'episode'";
    }

    static String q(String id) { return "\"" + id.replace("\"", "\"\"") + "\""; }
    static String s(Object o) { return o == null ? "" : String.valueOf(o); }
    static long n(Object o) { return o instanceof Number ? ((Number) o).longValue() : 0; }

    /**
     * Copy name's tables from the old file into target (a fresh, empty database on name's own file). Returns the rows
     * per table. Throws when any count differs: the caller then throws the new file away and keeps the old one.
     */
    public static Map<String, Long> copy(Db target, String oldPath, String name) {
        rank(name);
        target.exec("ATTACH DATABASE ? AS old", oldPath);
        try {
            List<Map<String, Object>> schema = target.rows("SELECT type, name, tbl_name, sql FROM old.sqlite_master WHERE sql IS NOT NULL ORDER BY rowid");
            Set<String> virtual = new HashSet<>();
            for (Map<String, Object> r : schema)
                if ("table".equals(r.get("type")) && s(r.get("sql")).toUpperCase(java.util.Locale.ROOT).startsWith("CREATE VIRTUAL TABLE")) virtual.add(s(r.get("name")));
            List<String> tables = new ArrayList<>();
            for (Map<String, Object> r : schema) {
                String t = s(r.get("name"));
                if (!"table".equals(r.get("type")) || t.startsWith("sqlite_") || shadow(t, virtual) || !owns(name, t)) continue;
                tables.add(t);
                if (target.rows("SELECT 1 FROM main.sqlite_master WHERE name=?", t).isEmpty()) target.exec(s(r.get("sql")));
            }
            Map<String, Long> counts = new LinkedHashMap<>();
            for (String t : tables) {
                List<String> cols = new ArrayList<>();
                for (Map<String, Object> c : target.rows("PRAGMA old.table_info(" + q(t) + ")")) cols.add(q(s(c.get("name"))));
                String list = String.join(", ", cols), w = where(name, t);
                target.exec("INSERT INTO main." + q(t) + " (rowid, " + list + ") SELECT rowid, " + list + " FROM old." + q(t) + w);
                long was = n(target.rows("SELECT COUNT(*) AS n FROM old." + q(t) + w).get(0).get("n"));
                long now = n(target.rows("SELECT COUNT(*) AS n FROM main." + q(t)).get(0).get("n"));
                if (was != now) throw new IllegalStateException(name + "." + t + ": " + now + " rows copied of " + was);
                counts.put(t, now);
            }
            for (Map<String, Object> r : schema)
                if ("index".equals(r.get("type")) && tables.contains(s(r.get("tbl_name")))
                        && target.rows("SELECT 1 FROM main.sqlite_master WHERE name=?", s(r.get("name"))).isEmpty()) target.exec(s(r.get("sql")));
            return counts;
        } finally {
            target.exec("DETACH DATABASE old");
        }
    }

    /** an FTS5 table's own storage (name_data, name_idx, name_content, name_docsize, name_config): made with the table */
    static boolean shadow(String t, Set<String> virtual) {
        for (String v : virtual) if (t.startsWith(v + "_")) return true;
        return false;
    }
}
