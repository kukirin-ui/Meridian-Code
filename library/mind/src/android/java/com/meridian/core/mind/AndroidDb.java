package com.meridian.core.mind;

import android.content.Context;

import androidx.sqlite.SQLiteConnection;
import androidx.sqlite.SQLiteStatement;
import androidx.sqlite.driver.bundled.BundledSQLiteDriver;

import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;

import meridian.kernel.db.Db;
import meridian.kernel.db.Pool;
import meridian.library.mind.Split;

/**
 * Core's knowledge on the phone (2026-12-13): four databases, each with its owner (library/mind Split: learning, fixes,
 * knowledge, ledger), on androidx's bundled SQLite (it has FTS5; Android's own SQLite has not). Each file has one writer
 * and a few readers (kernel/db Pool.readerCount: half the CPUs, 3 to 6), in WAL mode with a busy timeout, so a read never waits for a write and a write to
 * one database never stops another. synchronous=NORMAL, except the ledger: FULL, it is the record of everything.
 * The bundled SQLite's connections are not thread-safe; the pool gives each to one thread at a time.
 *
 * The first time, the old single file (meridian-mind.db) is split into the four (Split.copy, counted per table) and kept
 * as meridian-mind.db.pre-split. If that fails, Core keeps working on the old file, with one pool for all four names,
 * and Health says so (split()).
 * Values come back as Long, Double, String or null.
 */
public final class AndroidDb implements Db {
    private static final Map<String, AndroidDb> OPEN = new LinkedHashMap<>();
    private static volatile String splitState = "";   /* "" not yet, "split", "legacy: why", "fresh" */
    /** reader connections per database file: half the CPUs, 3 to 6 (kernel/db Pool.readerCount, with the sources) */
    private static final int READERS = Pool.readerCount(Runtime.getRuntime().availableProcessors());
    private static final String DONE = "meridian-db-split.done", BACKUP = Split.OLD + ".pre-split";

    private final Pool<SQLiteConnection> pool;

    private AndroidDb(Pool<SQLiteConnection> pool) { this.pool = pool; }

    /** one of Core's four databases: Split.LEARNING, FIXES, KNOWLEDGE or LEDGER */
    public static synchronized AndroidDb get(Context ctx, String name) {
        Split.rank(name);
        AndroidDb d = OPEN.get(name);
        if (d != null) return d;
        Context app = ctx.getApplicationContext();
        if (splitState.isEmpty()) splitState = split(app);
        if (splitState.startsWith("legacy")) {
            /* the old file for every name, behind one pool: one writer, as before the split */
            AndroidDb one = OPEN.get("legacy");
            if (one == null) { one = new AndroidDb(open(app.getDatabasePath(Split.OLD).getPath(), "legacy", 0, false)); OPEN.put("legacy", one); }
            OPEN.put(name, one);
            return one;
        }
        d = new AndroidDb(open(app.getDatabasePath(Split.file(name)).getPath(), name, Split.rank(name), Split.LEDGER.equals(name)));
        OPEN.put(name, d);
        return d;
    }

    /** reader connections each database has */
    public static int readers() { return READERS; }

    /** how the split went: "split", "fresh" (a new phone: no old file), or "legacy: why" (still on the old file) */
    public static String split() { return splitState; }

    /** every database's waits (calls, slow ones over 50 ms, the longest), for Health */
    public static List<Map<String, Object>> waits() { return Pool.allWaits(); }

    /** every open database, by name (Survival checks each) */
    public static synchronized Map<String, AndroidDb> all(Context ctx) {
        Map<String, AndroidDb> out = new LinkedHashMap<>();
        for (String n : Split.NAMES) out.put(n, get(ctx, n));
        return out;
    }

    /* ---------------------------------------------------------------- opening */

    private static final BundledSQLiteDriver DRIVER = new BundledSQLiteDriver();

    private static Pool<SQLiteConnection> open(String path, String name, int rank, boolean full) {
        SQLiteConnection w = DRIVER.open(path);
        step(w, "PRAGMA journal_mode=WAL");
        step(w, "PRAGMA busy_timeout=5000");
        step(w, full ? "PRAGMA synchronous=FULL" : "PRAGMA synchronous=NORMAL");
        List<SQLiteConnection> readers = new ArrayList<>();
        for (int i = 0; i < READERS; i++) {
            SQLiteConnection r = DRIVER.open(path);
            step(r, "PRAGMA busy_timeout=5000");
            step(r, "PRAGMA query_only=1");   /* a reader can never write, whatever it is given */
            readers.add(r);
        }
        return new Pool<>(name, rank, w, readers, RUN);
    }

    /** the old file split into four, once; any failure leaves the old file in use and the new files gone */
    private static String split(Context app) {
        File old = app.getDatabasePath(Split.OLD), dir = old.getParentFile(), done = new File(dir, DONE);
        if (done.exists()) return "split";
        if (!old.exists()) {
            if (new File(dir, BACKUP).exists() || new File(dir, Split.file(Split.KNOWLEDGE)).exists()) return "split";
            write(done, "fresh");
            return "fresh";
        }
        try {
            SQLiteConnection o = DRIVER.open(old.getPath());
            try { step(o, "PRAGMA wal_checkpoint(TRUNCATE)"); } finally { o.close(); }
            StringBuilder note = new StringBuilder();
            for (String name : Split.NAMES) {
                File f = new File(dir, Split.file(name));
                drop(f);
                SQLiteConnection c = DRIVER.open(f.getPath());
                try {
                    step(c, "PRAGMA journal_mode=WAL");
                    Map<String, Long> counts = Split.copy(one(c), old.getPath(), name);
                    long rows = 0; for (long v : counts.values()) rows += v;
                    note.append(name).append(' ').append(rows).append(" rows; ");
                    step(c, "PRAGMA wal_checkpoint(TRUNCATE)");
                    List<Map<String, Object>> ok = rows(c, "PRAGMA quick_check");
                    if (ok.isEmpty() || !"ok".equals(String.valueOf(ok.get(0).values().iterator().next()))) throw new IllegalStateException(name + ": quick_check " + ok);
                } finally { c.close(); }
            }
            for (String ext : new String[] { "", "-wal", "-shm" }) {
                File a = new File(dir, Split.OLD + ext);
                if (a.exists() && !a.renameTo(new File(dir, BACKUP + ext))) throw new IllegalStateException("could not keep the old file as " + BACKUP + ext);
            }
            write(done, note.toString());
            return "split";
        } catch (Throwable e) {
            for (String name : Split.NAMES) drop(new File(dir, Split.file(name)));
            return "legacy: " + (e.getMessage() == null ? e.toString() : e.getMessage());
        }
    }

    private static void drop(File f) { for (String ext : new String[] { "", "-wal", "-shm", "-journal" }) { File x = new File(f.getPath() + ext); if (x.exists()) x.delete(); } }
    private static void write(File f, String text) {
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) { out.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)); } catch (Exception ignored) { }
    }

    /** a Db over one connection, for the split (one thread) */
    private static Db one(final SQLiteConnection c) {
        return new Db() {
            @Override public void exec(String sql, Object... args) { RUN.exec(c, sql, args); }
            @Override public List<Map<String, Object>> rows(String sql, Object... args) { return RUN.rows(c, sql, args); }
        };
    }

    /* ---------------------------------------------------------------- statements */

    private static void step(SQLiteConnection c, String sql) { SQLiteStatement s = c.prepare(sql); try { while (s.step()) { } } finally { s.close(); } }
    private static List<Map<String, Object>> rows(SQLiteConnection c, String sql) { return RUN.rows(c, sql); }

    private static SQLiteStatement bind(SQLiteConnection c, String sql, Object[] args) {
        SQLiteStatement s = c.prepare(sql);
        for (int i = 0; args != null && i < args.length; i++) {
            Object a = args[i];
            if (a == null) s.bindNull(i + 1);
            else if (a instanceof Long || a instanceof Integer) s.bindLong(i + 1, ((Number) a).longValue());
            else if (a instanceof Double || a instanceof Float) s.bindDouble(i + 1, ((Number) a).doubleValue());
            else if (a instanceof Boolean) s.bindLong(i + 1, (Boolean) a ? 1 : 0);
            else s.bindText(i + 1, a.toString());
        }
        return s;
    }

    static final Pool.Runner<SQLiteConnection> RUN = new Pool.Runner<SQLiteConnection>() {
        @Override public void exec(SQLiteConnection c, String sql, Object... args) {
            SQLiteStatement s = bind(c, sql, args); try { while (s.step()) { } } finally { s.close(); }
        }
        @Override public List<Map<String, Object>> rows(SQLiteConnection c, String sql, Object... args) {
            SQLiteStatement s = bind(c, sql, args);
            try {
                List<Map<String, Object>> out = new ArrayList<>();
                while (s.step()) {
                    Map<String, Object> r = new LinkedHashMap<>();
                    int n = s.getColumnCount();
                    for (int i = 0; i < n; i++) {
                        String k = s.getColumnName(i);
                        if (s.isNull(i)) { r.put(k, null); continue; }
                        switch (s.getColumnType(i)) {
                            case 1: r.put(k, s.getLong(i)); break;      /* SQLITE_INTEGER */
                            case 2: r.put(k, s.getDouble(i)); break;    /* SQLITE_FLOAT */
                            default: r.put(k, s.getText(i));
                        }
                    }
                    out.add(r);
                }
                return out;
            } finally { s.close(); }
        }
    };

    /* ---------------------------------------------------------------- Db */

    @Override public void exec(String sql, Object... args) { pool.exec(sql, args); }
    @Override public List<Map<String, Object>> rows(String sql, Object... args) { return pool.rows(sql, args); }
    @Override public <T> T tx(Callable<T> work) throws Exception { return pool.tx(work); }
    /** a group of statements that read and then change, with this database's writer held (no transaction) */
    @Override public <T> T write(Callable<T> work) { return pool.write(work); }
    public String name() { return pool.name(); }
}
