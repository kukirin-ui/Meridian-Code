package meridian.library.mind;

import java.util.List;
import java.util.Map;

/**
 * The SQLite the Mind keeps its knowledge in (with FTS5). On the phone: androidx's bundled SQLite (BundledSQLiteDriver,
 * the same engine the old Core used); in the tests: Python's sqlite3, a real SQLite with FTS5. The Mind's SQL is the same
 * for both. Values: String, Long, Double or null.
 */
public interface Db {
    /** a statement that returns nothing */
    void exec(String sql, Object... args);
    /** the rows of a query, each column by name */
    List<Map<String, Object>> rows(String sql, Object... args);
}
