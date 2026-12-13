package meridian.library.mind;

import meridian.library.testdb.PyDb;
import static org.junit.Assert.*;

import java.io.File;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.Test;

/** The one old database becomes four, each with its owner's tables and every row; the Mind works on its own file after. */
public final class SplitTest {
    static long n(PyDb db, String sql) { return ((Number) db.rows(sql).get(0).get("n")).longValue(); }

    @Test public void theOldFileBecomesFourAndNothingIsLost() throws Exception {
        File dir = Files.createTempDirectory("split").toFile();
        String old = new File(dir, Split.OLD).getPath();
        AtomicLong clock = new AtomicLong(1_765_000_000_000L), seq = new AtomicLong();
        try (PyDb o = new PyDb(old)) {
            Mind mind = new Mind(o, clock::incrementAndGet, () -> String.format("%013d", seq.incrementAndGet()));
            mind.put(Map.of("title", "Vulkan on Xclipse", "body", "all layers on the GPU with -ngl 99"), "chat");
            mind.put(Map.of("title", "Fewer threads", "body", "four threads beside the GPU are faster"), "chat");
            mind.outcome(Map.of("action", "search:ddg", "reward", 1.0), "nullcloud");
            o.exec("INSERT INTO retired (id, kind, row, reason, at) VALUES ('d1','doc','{}','x',1), ('e1','episode','{}','y',2)");
            /* the other owners' tables, as their stores make them */
            o.exec("CREATE TABLE IF NOT EXISTS episode (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, prompt TEXT NOT NULL)");
            o.exec("CREATE INDEX IF NOT EXISTS episode_id ON episode (id)");
            o.exec("CREATE VIRTUAL TABLE IF NOT EXISTS episode_fts USING fts5(prompt, slot UNINDEXED, id UNINDEXED, tokenize='unicode61 remove_diacritics 2')");
            o.exec("INSERT INTO episode (n, id, prompt) VALUES (7, 'ep7', 'fix the gradle build'), (9, 'ep9', 'tune vulkan')");
            o.exec("INSERT INTO episode_fts (rowid, prompt, slot, id) VALUES (7, 'fix the gradle build', 'code', 'ep7'), (9, 'tune vulkan', 'tune', 'ep9')");
            o.exec("CREATE TABLE IF NOT EXISTS kv (ns TEXT NOT NULL, k TEXT NOT NULL, v TEXT, t INTEGER NOT NULL, PRIMARY KEY (ns, k))");
            o.exec("INSERT INTO kv VALUES ('learned', 'c1', '{}', 5)");
            o.exec("CREATE TABLE IF NOT EXISTS lib_cards (id INTEGER PRIMARY KEY, sig TEXT NOT NULL)");
            o.exec("CREATE VIRTUAL TABLE IF NOT EXISTS lib_fts USING fts5(sig, etext, file, code, tokenize='unicode61 remove_diacritics 2')");
            o.exec("INSERT INTO lib_cards (id, sig) VALUES (3, 'gradle-oom')");
            o.exec("INSERT INTO lib_fts (rowid, sig, etext, file, code) VALUES (3, 'gradle-oom', 'Java heap space', 'build.gradle', 'org.gradle.jvmargs')");
            o.exec("CREATE TABLE IF NOT EXISTS trust (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, hash TEXT NOT NULL)");
            o.exec("INSERT INTO trust (id, hash) VALUES ('t1', 'h1'), ('t2', 'h2')");
            o.exec("CREATE TABLE IF NOT EXISTS proof (id TEXT PRIMARY KEY, at INTEGER NOT NULL)");
            o.exec("INSERT INTO proof VALUES ('p1', 1)");
        }
        long total = 0;
        for (String name : Split.NAMES) {
            try (PyDb t = new PyDb(new File(dir, Split.file(name)).getPath())) {
                Map<String, Long> c = Split.copy(t, old, name);
                for (long v : c.values()) total += v;
                if (name.equals(Split.KNOWLEDGE)) {
                    assertTrue(c.toString(), c.keySet().containsAll(List.of("doc", "text_fts", "arm", "outcome", "retired", "meta")));
                    assertEquals(1L, (long) c.get("retired"));
                    Mind m2 = new Mind(t, clock::incrementAndGet, () -> "x");
                    List<?> hits = (List<?>) m2.query(Map.of("q", "vulkan gpu")).get("hits");
                    assertFalse("the Mind finds its documents on its own file", hits.isEmpty());
                    assertEquals(0L, n(t, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('episode','lib_cards','trust')"));
                }
                if (name.equals(Split.LEARNING)) {
                    assertEquals(c.toString(), 2L, (long) c.get("episode"));
                    assertEquals(1L, (long) c.get("retired"));
                    assertEquals("the FTS index keeps its rowids", 9L, n(t, "SELECT rowid AS n FROM episode_fts WHERE episode_fts MATCH 'vulkan'"));
                    assertEquals(1L, n(t, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='episode_id'"));
                }
                if (name.equals(Split.FIXES)) assertEquals(3L, n(t, "SELECT rowid AS n FROM lib_fts WHERE lib_fts MATCH 'heap'"));
                if (name.equals(Split.LEDGER)) {
                    assertEquals(2L, (long) c.get("trust"));
                    t.exec("INSERT INTO trust (id, hash) VALUES ('t3', 'h3')");
                    assertEquals("the ledger's sequence goes on where it was", 3L, n(t, "SELECT seq AS n FROM trust WHERE id='t3'"));
                }
            }
        }
        try (PyDb o = new PyDb(old)) {
            long was = 0;
            for (Map<String, Object> r : o.rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%\\_data' ESCAPE '\\' AND name NOT LIKE '%\\_idx' ESCAPE '\\' AND name NOT LIKE '%\\_content' ESCAPE '\\' AND name NOT LIKE '%\\_docsize' ESCAPE '\\' AND name NOT LIKE '%\\_config' ESCAPE '\\'"))
                was += n(o, "SELECT COUNT(*) AS n FROM \"" + r.get("name") + "\"");
            assertEquals("every row of the old file is in exactly one new file", was, total);
        }
    }

    @Test public void theLockOrderAndTheFiles() {
        assertEquals(1, Split.rank("learning")); assertEquals(4, Split.rank("ledger"));
        assertTrue(Split.rank("knowledge") > Split.rank("fixes") && Split.rank("ledger") > Split.rank("knowledge"));
        assertEquals("meridian-ledger.db", Split.file("ledger"));
        assertTrue(Split.owns("knowledge", "some_new_table"));
        try { Split.file("other"); fail(); } catch (IllegalArgumentException expected) { }
    }
}
