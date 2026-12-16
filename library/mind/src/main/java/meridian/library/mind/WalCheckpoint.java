package meridian.library.mind;

import java.util.List;
import java.util.Map;

/** Validates the three-column result of PRAGMA wal_checkpoint(...). */
public final class WalCheckpoint {
    private WalCheckpoint() { }

    public static void verify(List<Map<String, Object>> rows, String source) {
        if (rows == null || rows.isEmpty()) throw new IllegalStateException(source + ": WAL checkpoint returned no result");
        Map<String, Object> row = rows.get(0);
        long busy = number(row.get("busy"));
        long log = number(row.get("log"));
        long checkpointed = number(row.get("checkpointed"));
        boolean noWal = log == -1 && checkpointed == -1;
        boolean complete = noWal || (log >= 0 && checkpointed >= log);
        if (busy != 0 || !complete) {
            throw new IllegalStateException(source + ": WAL checkpoint incomplete (busy=" + busy
                + ", log=" + log + ", checkpointed=" + checkpointed + ")");
        }
    }

    private static long number(Object value) {
        return value instanceof Number ? ((Number) value).longValue() : Long.MIN_VALUE;
    }
}
