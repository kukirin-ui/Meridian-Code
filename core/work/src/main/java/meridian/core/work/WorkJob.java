package meridian.core.work;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * One job on Core's job threads, with whose it is (app and id), so a job the pool never ran can still be answered.
 * When Core's work service ends, every job still waiting in line and every job still marked running ends with an
 * error for its app instead of leaving the page waiting for an answer that never comes.
 */
public final class WorkJob implements Runnable {
    public final String app, id;
    private final Runnable work;

    public WorkJob(String app, String id, Runnable work) { this.app = app; this.id = id; this.work = work; }

    @Override public void run() { work.run(); }

    /** the "app:id" key Core's running list uses */
    public static String key(String app, String id) { return app + ":" + id; }

    /**
     * The jobs to end when the service stops: those the pool gave back without running them, and those still marked
     * running (their threads are being interrupted). Each once, as {app, id}; a key splits at its first ':' (an app name
     * has none, an id may).
     */
    public static List<String[]> leftovers(List<Runnable> notRun, Set<String> running) {
        Set<String> keys = new LinkedHashSet<>();
        for (Runnable r : notRun) if (r instanceof WorkJob) keys.add(key(((WorkJob) r).app, ((WorkJob) r).id));
        keys.addAll(running);
        List<String[]> out = new ArrayList<>();
        for (String k : keys) {
            int c = k.indexOf(':');
            if (c > 0) out.add(new String[] { k.substring(0, c), k.substring(c + 1) });
        }
        return out;
    }
}
