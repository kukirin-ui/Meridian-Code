package meridian.reach;

import java.util.List;

/** One database connection. The phone and the tests each bring their own SQLite. */
public interface Db {
    void exec(String sql, Object... args);
    List<Object[]> query(String sql, Object... args);
    void tx(Runnable work);
    void close();
}
