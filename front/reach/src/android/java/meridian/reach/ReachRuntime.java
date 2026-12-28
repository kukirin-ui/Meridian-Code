package meridian.reach;

import android.content.Context;

/** Wires the phone's database and Core. Opening Core is never on the thread that answers the page. */
public final class ReachRuntime {
    public final Session session;
    private final String problem;
    private final Clock clock = new Clock() {
        @Override public long now() { return System.currentTimeMillis(); }
        @Override public void sleep(long ms) {
            try { Thread.sleep(ms); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
    };
    private final Starts starts = new Starts(clock);
    private volatile Runnable onChange;

    public ReachRuntime(Context ctx) {
        Session session = null;
        String problem = null;
        try {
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
        if ("again".equals(method)) {
            lookAsync(onChange);
            return session.call(pageUrl, method, args);
        }
        return session.call(pageUrl, method, args);
    }

    /** Leaving the screen. A look already inside a provider finishes. No later look starts. */
    public void stopLooks() { starts.stop(); }

    /** One series of looks. A second request while it runs restarts after the current look, it does not run beside it. */
    public void lookAsync(final Runnable changed) {
        if (session == null) return;
        onChange = changed;
        session.noteInstalled();
        if (!session.installedNow()) {
            if (changed != null) changed.run();
            return;
        }
        session.stillStarting();
        starts.begin(new Runnable() { public void run() { session.look(); } },
            new Starts.Judge() {
                public boolean here() { return session.here(); }
                public boolean missing() { return !session.installedNow(); }
                public void starting() { session.stillStarting(); }
                public void away() { }
            },
            new Runnable() { public void run() { if (changed != null) changed.run(); } });
    }
}
