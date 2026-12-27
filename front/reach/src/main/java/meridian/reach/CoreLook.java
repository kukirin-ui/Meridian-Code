package meridian.reach;

/** Asks Core on a thread the page does not wait on. A Core that never answers costs one deadline, not the screen. */
public final class CoreLook {
    public static final long DEADLINE_MS = 400L;
    private CoreLook() { }

    /** True when the work finished before the deadline. The worker is a daemon, so a hang does not hold the process. */
    public static boolean finish(final Runnable work, long deadlineMs) {
        final boolean[] done = new boolean[] { false };
        Thread t = new Thread(new Runnable() {
            public void run() {
                try { work.run(); }
                finally { done[0] = true; }
            }
        }, "reach-core-look");
        t.setDaemon(true);
        t.start();
        try { t.join(deadlineMs); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        return done[0];
    }
}
