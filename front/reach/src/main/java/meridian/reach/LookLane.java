package meridian.reach;

/**
 * One look at Core. A second request while it runs is remembered once, not started again.
 * The page is told at the deadline, and again when a late answer arrives.
 */
public final class LookLane {
    private boolean running;
    private boolean again;
    private int workers;

    public synchronized int workers() { return workers; }
    public synchronized boolean remembered() { return again; }
    public synchronized boolean running() { return running; }

    public void request(final Runnable work, final Runnable late, final Runnable done, final long deadlineMs) {
        synchronized (this) {
            if (running) { again = true; return; }
            running = true;
        }
        Thread lane = new Thread(new Runnable() {
            public void run() { loop(work, late, done, deadlineMs); }
        }, "reach-look-lane");
        lane.setDaemon(true);
        lane.start();
    }

    private void loop(final Runnable work, final Runnable late, final Runnable done, long deadlineMs) {
        while (true) {
            final boolean[] finished = new boolean[] { false };
            Thread worker = new Thread(new Runnable() {
                public void run() {
                    try { work.run(); }
                    finally { synchronized (finished) { finished[0] = true; } }
                }
            }, "reach-core-look");
            worker.setDaemon(true);
            synchronized (this) { workers++; }
            worker.start();
            try { worker.join(deadlineMs); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            boolean onTime;
            synchronized (finished) { onTime = finished[0]; }
            if (!onTime) {
                if (late != null) late.run();
                try { worker.join(); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            }
            if (done != null) done.run();
            synchronized (this) {
                if (again) { again = false; continue; }
                running = false;
                return;
            }
        }
    }
}
