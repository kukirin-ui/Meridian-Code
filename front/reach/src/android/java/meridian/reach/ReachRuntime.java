package meridian.reach;

import android.content.Context;

/** Wires the phone's database, Core and the one HTTP client. Disk work stays off the thread that draws. */
public final class ReachRuntime {
    public final Session session;
    private final Object lock = new Object();

    public ReachRuntime(Context ctx) {
        Clock clock = new Clock() {
            @Override public long now() { return System.currentTimeMillis(); }
            @Override public void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
        };
        Store store = new Store(new AndroidDb(ctx), clock);
        store.open();
        session = new Session(store, new AndroidCore(ctx), clock);
    }

    public String call(String pageUrl, String method, String args) {
        synchronized (lock) { return session.call(pageUrl, method, args); }
    }
    public void open() { synchronized (lock) { session.open(); } }
}
