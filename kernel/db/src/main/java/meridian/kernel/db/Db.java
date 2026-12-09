package meridian.kernel.db;

import java.util.List;
import java.util.Map;

/**
 * The one SQLite interface every store is written against. On the phone: androidx's bundled SQLite for the Mind's database
 * (library/mind AndroidDb, with FTS5) and the framework's for Core's port database (bus/ports); in the tests: Python's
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
}
