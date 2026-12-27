package meridian.reach;

import android.content.Context;

/** Wires the phone's database and Core. Opening Core is never on the thread that answers the page. */
public final class ReachRuntime {
    public final Session session;
    private final String problem;

    public ReachRuntime(Context ctx) {
        Session session = null;
        String problem = null;
        try {
            Clock clock = new Clock() {
                @Override public long now() { return System.currentTimeMillis(); }
                @Override public void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
            };
            Store store = new Store(new AndroidDb(ctx), clock);
            store.open();
            session = new Session(store, new AndroidCore(ctx), clock);
        } catch (RuntimeException e) {
            problem = DbWords.failed(e.getMessage());
        }
        this.session = session;
        this.problem = problem;
    }

    public String call(String pageUrl, String method, String args) {
        if (problem != null) return BridgeGate.err(problem);
        return session.call(pageUrl, method, args);
    }

    /** Runs the look on its own thread and tells the page when it has an answer, including a miss. */
    public void lookAsync(final Runnable changed) {
        if (session == null) return;
        Thread t = new Thread(new Runnable() { public void run() {
            boolean done = CoreLook.finish(new Runnable() { public void run() { session.look(); } }, CoreLook.DEADLINE_MS);
            if (!done) session.markLate();
            if (changed != null) changed.run();
        } }, "reach-core");
        t.setDaemon(true);
        t.start();
    }
}
