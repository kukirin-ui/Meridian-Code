package meridian.update.release;

import java.util.ArrayList;
import java.util.List;

/**
 * Plain-Java install queue and status dispatcher for family updates.
 * Holds the currently attached UI sink so recreated pages still receive "installed" and "done" events,
 * and advances the queue even when STATUS_PENDING_USER_ACTION arrives without a confirm intent.
 */
public final class InstallQueue {
    public static final int STATUS_PENDING_USER_ACTION = -1;
    public static final int STATUS_SUCCESS = 0;
    public static final int STATUS_FAILURE_ABORTED = 3;

    public interface Sink { void emit(String kind, String json); }
    public interface PkgLookup { String pkgOf(String id); }
    public interface Starter { void start(String id); }

    private final List<String> queue = new ArrayList<>();
    private volatile Sink activeSink;

    public void attach(Sink sink) {
        activeSink = sink;
    }

    public void emit(String kind, String json) {
        Sink s = activeSink;
        if (s != null) s.emit(kind, json);
    }

    public void start(List<String> appIds, String selfPkg, PkgLookup lookup, Starter starter) {
        synchronized (queue) {
            queue.clear();
            String last = null;
            for (String id : appIds) {
                if (selfPkg != null && selfPkg.equals(lookup.pkgOf(id))) last = id;
                else queue.add(id);
            }
            if (last != null) queue.add(last);
        }
        next(starter);
    }

    public void onStatus(String id, int status, String statusMessage, boolean hasConfirm, Runnable onConfirm, Starter starter) {
        if (status == STATUS_PENDING_USER_ACTION) {
            if (!hasConfirm || onConfirm == null) {
                emit("installed", resultJson(id, false, "Android's installer did not open"));
                next(starter);
                return;
            }
            try {
                onConfirm.run();
            } catch (Throwable t) {
                emit("installed", resultJson(id, false, "Android's installer did not open"));
                next(starter);
            }
            return;
        }
        boolean ok = status == STATUS_SUCCESS;
        String msg = ok ? "installed"
            : status == STATUS_FAILURE_ABORTED ? "not installed (cancelled)"
            : "not installed: " + String.valueOf(statusMessage);
        emit("installed", resultJson(id, ok, msg));
        next(starter);
    }

    public void next(Starter starter) {
        final String id;
        synchronized (queue) {
            if (queue.isEmpty()) { emit("done", "{}"); return; }
            id = queue.remove(0);
        }
        starter.start(id);
    }

    public static String resultJson(String id, boolean ok, String msg) {
        return "{\"app\":\"" + esc(id) + "\",\"ok\":" + ok + ",\"msg\":\"" + esc(msg) + "\"}";
    }

    private static String esc(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < ' ') b.append(String.format("\\u%04x", (int) c));   /* Android's reasons may hold line ends, which JSON does not take */
            else b.append(c);
        }
        return b.toString();
    }
}
