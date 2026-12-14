package meridian.kernel.db;

import java.util.List;
import java.util.Map;

/**
 * The one SQLite interface every store is written against. On the phone: androidx's bundled SQLite for Core's four
 * knowledge databases (library/mind AndroidDb, with FTS5, each one writer and half-the-CPUs readers, 3 to 6, through kernel/db Pool) and the framework's for Core's port database (bus/ports); in the tests: Python's
 * sqlite3, a real SQLite with FTS5 (library/test-db PyDb). The SQL is the same for all. Values: String, Long, Double or null.
 */
public interface Db {
    /** a statement that returns nothing */
    void exec(String sql, Object... args);
    /** the rows of a query, each column by name */
    List<Map<String, Object>> rows(String sql, Object... args);
    /** statements that belong together: all of them or none. On the phone BEGIN IMMEDIATE .. COMMIT (AndroidDb); a store
     *  that has no transactions runs the work as it is. */
    default <T> T tx(java.util.concurrent.Callable<T> work) throws Exception { return work.call(); }
    /** statements that read and then change, kept together: no other writer between them (on the phone the database's one
     *  writer is held, kernel/db Pool; no transaction). A store without writers of its own runs the work as it is. */
    default <T> T write(java.util.concurrent.Callable<T> work) {
        try { return work.call(); } catch (RuntimeException e) { throw e; } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
