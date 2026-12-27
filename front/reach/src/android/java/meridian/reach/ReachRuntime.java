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

    private final LookLane lane = new LookLane();

    /** One look. A second request while it runs is remembered once. The page hears the deadline and the late answer. */
    public void lookAsync(final Runnable changed) {
        if (session == null) return;
        session.noteInstalled();
        if (!session.installedNow()) {
            if (changed != null) changed.run();
            return;
        }
        lane.request(new Runnable() { public void run() { session.look(); } },
            new Runnable() { public void run() { session.markLate(); if (changed != null) changed.run(); } },
            new Runnable() { public void run() { if (changed != null) changed.run(); } },
            CoreLook.DEADLINE_MS);
    }
}
