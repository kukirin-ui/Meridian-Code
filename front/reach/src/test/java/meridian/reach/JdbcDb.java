package meridian.reach;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

/** SQLite for the JVM tests. org.sqlite is Apache-2.0. The phone uses its own driver. */
public final class JdbcDb implements Db {
    private final Connection conn;

    public JdbcDb(String path) {
        try {
            Class.forName("org.sqlite.JDBC");
            conn = DriverManager.getConnection("jdbc:sqlite:" + path);
            exec("PRAGMA foreign_keys=ON");
            exec("PRAGMA journal_mode=WAL");
            exec("PRAGMA synchronous=NORMAL");
            exec("PRAGMA busy_timeout=5000");
        } catch (Exception e) { throw new IllegalStateException(e.getMessage(), e); }
    }

    @Override public void exec(String sql, Object... args) {
        try (PreparedStatement ps = conn.prepareStatement(sql)) { bind(ps, args); ps.execute(); }
        catch (SQLException e) { throw new IllegalStateException(e.getMessage(), e); }
    }

    @Override public List<Object[]> query(String sql, Object... args) {
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            bind(ps, args);
            try (ResultSet rs = ps.executeQuery()) {
                int n = rs.getMetaData().getColumnCount();
                List<Object[]> out = new ArrayList<Object[]>();
                while (rs.next()) {
                    Object[] row = new Object[n];
                    for (int i = 0; i < n; i++) row[i] = rs.getObject(i + 1);
                    out.add(row);
                }
                return out;
            }
        } catch (SQLException e) { throw new IllegalStateException(e.getMessage(), e); }
    }

    private static void bind(PreparedStatement ps, Object[] args) throws SQLException {
        if (args == null) return;
        for (int i = 0; i < args.length; i++) {
            if (args[i] == null) ps.setObject(i + 1, null);
            else ps.setObject(i + 1, args[i]);
        }
    }

    @Override public void tx(Runnable work) {
        try {
            conn.setAutoCommit(false);
            work.run();
            conn.commit();
        } catch (RuntimeException e) {
            try { conn.rollback(); } catch (SQLException ignored) { }
            throw e;
        } catch (SQLException e) { throw new IllegalStateException(e.getMessage(), e); }
        finally { try { conn.setAutoCommit(true); } catch (SQLException e) { throw new IllegalStateException(e); } }
    }

    @Override public void close() { try { conn.close(); } catch (SQLException e) { throw new IllegalStateException(e); } }
}
