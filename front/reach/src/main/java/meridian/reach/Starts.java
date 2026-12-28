package meridian.reach;

/**
 * Looks while Core is starting. Again after 1 s, 2 s, 4 s and 8 s.
 * Five looks at most. The first good answer ends it. stop() ends it.
 * A second request does not start a second look.
 */
public final class Starts {
    public static final long[] GAP_MS = { 1000L, 2000L, 4000L, 8000L };
    public static final int LOOKS = GAP_MS.length + 1;

    /** What the screen should do with the look that just finished. */
    public interface Judge {
        boolean here();
        boolean missing();
        void starting();
        void away();
    }

    private final Clock clock;
    private final Object lock = new Object();
    private boolean busy, stop, rerun, wake;
    private int ran;

    public Starts(Clock clock) { this.clock = clock; }

    /** No further look. One that has already started is allowed to finish. */
    public void stop() {
        synchronized (lock) { stop = true; rerun = false; wake = true; }
    }

    public int ran() { synchronized (lock) { return ran; } }
    public boolean busy() { synchronized (lock) { return busy; } }

    /** Starts the five looks, or remembers one restart when a round is already running. */
    public void begin(final Runnable look, final Judge judge, final Runnable paint) {
        synchronized (lock) {
            if (busy) { rerun = true; stop = false; wake = true; return; }
            busy = true;
            stop = false;
            wake = false;
            ran = 0;
        }
        Thread thread = new Thread(new Runnable() {
            public void run() { cycles(look, judge, paint); }
        }, "reach-starts");
        thread.setDaemon(true);
        thread.start();
    }

    private void cycles(Runnable look, Judge judge, Runnable paint) {
        try {
            while (true) {
                round(look, judge, paint);
                synchronized (lock) {
                    if (rerun && !stop) { rerun = false; wake = false; ran = 0; continue; }
                    busy = false;
                    return;
                }
            }
        } catch (RuntimeException e) {
            synchronized (lock) { busy = false; }
            throw e;
        }
    }

    private void round(Runnable look, Judge judge, Runnable paint) {
        for (int i = 0; i < LOOKS; i++) {
            if (halted()) return;
            look.run();
            synchronized (lock) { ran++; }
            if (judge.here() || judge.missing()) { paint(paint); return; }
            if (i == LOOKS - 1) { judge.away(); paint(paint); return; }
            if (halted()) return;
            judge.starting();
            paint(paint);
            int why = pause(GAP_MS[i]);
            if (why != 0) return;
        }
    }

    /** 0 the gap ended, 1 stop, 2 a new round was asked for. */
    private int pause(long ms) {
        long left = ms;
        while (left > 0) {
            synchronized (lock) {
                if (stop) return 1;
                if (wake) { wake = false; return 2; }
            }
            long step = left < 100L ? left : 100L;
            clock.sleep(step);
            left -= step;
        }
        synchronized (lock) {
            if (stop) return 1;
            if (wake) { wake = false; return 2; }
            return 0;
        }
    }

    private boolean halted() { synchronized (lock) { return stop; } }

    private static void paint(Runnable paint) { if (paint != null) paint.run(); }
}
