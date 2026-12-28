package meridian.reach;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * The real provider order and its real time limits.
 * A Core that answers after 1.5 s or 6 s ends Here. One that never answers is Away after the fifth look.
 */
public final class StartsTest {
    private StartsTest() { }

    public static void all() throws Exception {
        Run.ok(ProviderOrder.EACH_MS == 400L && Starts.LOOKS == 5, "five looks, and each provider keeps its 400 ms");
        answersAfter(1500L, "a Core that answers after 1.5 s ends Here");
        answersAfter(6000L, "a Core that answers after 6 s ends Here");
        never();
        leaving();
        oneAtATime();
        thrownIsNotMissing();
    }

    static void answersAfter(long readyMs, String name) throws Exception {
        File file = File.createTempFile("reach-starts", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Door door = new Door(System.currentTimeMillis() + readyMs, true);
        Session session = new Session(store, door, clock);
        session.noteInstalled();
        final List<String> seen = new ArrayList<String>();
        Starts starts = new Starts(real());
        starts.begin(new Runnable() { public void run() { session.look(); } }, judge(session), paint(session, seen));
        waitUntil(starts, 25000L);
        String last = last(seen);
        boolean missing = false;
        boolean starting = false;
        synchronized (seen) {
            for (int i = 0; i < seen.size(); i++) {
                if (seen.get(i).indexOf("not installed") >= 0 || seen.get(i).indexOf("Not installed") >= 0) missing = true;
                if (seen.get(i).indexOf("Core is starting.") >= 0) starting = true;
            }
        }
        Run.ok(!starts.busy() && last.indexOf("Here.") >= 0, name);
        Run.ok(starts.ran() >= 2, "it looked again, it did not wait on one longer limit");
        Run.ok(starting && !missing, "the screen said Core is starting, and not that it is missing");
        db.close();
        file.delete();
    }

    static void never() throws Exception {
        File file = File.createTempFile("reach-never", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Door door = new Door(Long.MAX_VALUE, true);
        Session session = new Session(store, door, clock);
        session.noteInstalled();
        final List<String> seen = new ArrayList<String>();
        final long[] first = new long[] { -1L };
        Starts starts = new Starts(real());
        starts.begin(new Runnable() {
            public void run() {
                long t0 = System.nanoTime();
                session.look();
                long ms = (System.nanoTime() - t0) / 1000000L;
                synchronized (first) { if (first[0] < 0) first[0] = ms; }
            }
        }, judge(session), paint(session, seen));
        waitUntil(starts, 28000L);
        String last = last(seen);
        boolean missing = last.indexOf("not installed") >= 0 || last.indexOf("Not installed") >= 0;
        long took;
        synchronized (first) { took = first[0]; }
        Run.ok(starts.ran() == Starts.LOOKS, "a Core that never answers is judged after the fifth look");
        Run.ok(last.indexOf("Away") >= 0 && last.indexOf("Look again") >= 0, "the screen says Away and offers Look again");
        Run.ok(!missing, "not installed is not said when the package manager said it is there");
        Run.ok(took >= ProviderOrder.EACH_MS * 2 - 80 && took < ProviderOrder.EACH_MS * 3, "one look uses both real provider limits, not one long wait");
        Run.ok(door.coreCalls >= Starts.LOOKS && door.standbyCalls >= Starts.LOOKS, "every look asked Core and then the stand-in");
        db.close();
        file.delete();
    }

    static void leaving() throws Exception {
        File file = File.createTempFile("reach-leave", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Door door = new Door(Long.MAX_VALUE, true);
        Session session = new Session(store, door, clock);
        session.noteInstalled();
        Starts starts = new Starts(real());
        starts.begin(new Runnable() { public void run() { session.look(); } }, judge(session), null);
        Thread.sleep(200L);
        starts.stop();
        waitUntil(starts, 5000L);
        int ran = starts.ran();
        Thread.sleep(1500L);
        Run.ok(!starts.busy() && ran >= 1 && ran < Starts.LOOKS && starts.ran() == ran, "leaving the screen stops the looking");
        db.close();
        file.delete();
    }

    static void oneAtATime() throws Exception {
        File file = File.createTempFile("reach-one-look", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        final Door door = new Door(Long.MAX_VALUE, true);
        final Session session = new Session(store, door, clock);
        session.noteInstalled();
        Starts starts = new Starts(real());
        Runnable look = new Runnable() { public void run() { session.look(); } };
        starts.begin(look, judge(session), null);
        starts.begin(look, judge(session), null);
        long end = System.currentTimeMillis() + 3000L;
        while (System.currentTimeMillis() < end && door.maxFlight < 1) Thread.sleep(20L);
        Thread.sleep(300L);
        int mid = door.maxFlight;
        starts.stop();
        waitUntil(starts, 5000L);
        Run.ok(mid == 1 && door.maxFlight == 1 && starts.ran() < Starts.LOOKS, "two requests never look at once");
        db.close();
        file.delete();
    }

    static void thrownIsNotMissing() throws Exception {
        File file = File.createTempFile("reach-throw", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Session session = new Session(store, new CoreBus() {
            public boolean installed() { return true; }
            public boolean up() { throw new IllegalStateException("dead"); }
            public String read(String port) { return null; }
            public String publish(String port, String json) { return null; }
            public String post(long id, String method, String namespace, String value) { return null; }
        }, clock);
        session.noteInstalled();
        session.look();
        String doc = session.call(Name.PAGE, "state", "{}");
        Run.ok(doc.indexOf("Not installed") < 0 && doc.indexOf("not installed") < 0, "a failed look does not say Core is not installed");
        db.close();
        file.delete();
    }

    private static Starts.Judge judge(final Session session) {
        return new Starts.Judge() {
            public boolean here() { return session.here(); }
            public boolean missing() { return !session.installedNow(); }
            public void starting() { session.stillStarting(); }
            public void away() { }
        };
    }

    private static Runnable paint(final Session session, final List<String> seen) {
        return new Runnable() { public void run() {
            synchronized (seen) { seen.add(session.call(Name.PAGE, "state", "{}")); }
        } };
    }

    private static String last(List<String> seen) {
        synchronized (seen) { return seen.get(seen.size() - 1); }
    }

    private static void waitUntil(Starts starts, long cap) throws Exception {
        long end = System.currentTimeMillis() + cap;
        while (starts.busy() && System.currentTimeMillis() < end) Thread.sleep(30L);
    }

    private static Clock real() {
        return new Clock() {
            public long now() { return System.currentTimeMillis(); }
            public void sleep(long ms) {
                try { Thread.sleep(ms); }
                catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            }
        };
    }

    /** Core's provider, then the stand-in, each with the real deadline. Neither answers before readyAt. */
    private static final class Door implements CoreBus {
        final long readyAt;
        final boolean present;
        int coreCalls, standbyCalls, maxFlight, flight;
        boolean alive;

        Door(long readyAt, boolean present) { this.readyAt = readyAt; this.present = present; }

        public boolean installed() { return present; }

        public boolean up() {
            enter();
            try {
                ProviderOrder.Answer answer = ProviderOrder.choose(hang(true), hang(false), ProviderOrder.EACH_MS);
                boolean ok = answer.answered && answer.err == null && "core".equals(answer.which);
                if (ok) alive = true;
                return ok;
            } finally { leave(); }
        }

        public String read(String port) { return alive ? "{}" : null; }
        public String publish(String port, String json) { return alive ? null : "Core is not answering."; }
        public String post(long id, String method, String namespace, String value) { return alive ? null : "Core is not answering."; }

        private ProviderOrder.Call hang(final boolean core) {
            return new ProviderOrder.Call() {
                public ProviderOrder.Answer ask() {
                    if (core) coreCalls++; else standbyCalls++;
                    if (System.currentTimeMillis() >= readyAt) return new ProviderOrder.Answer(true, null, "ok", "");
                    try { Thread.sleep(2000L); }
                    catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                    if (System.currentTimeMillis() >= readyAt) return new ProviderOrder.Answer(true, null, "ok", "");
                    return ProviderOrder.Answer.none();
                }
            };
        }

        private void enter() {
            synchronized (this) { flight++; if (flight > maxFlight) maxFlight = flight; }
        }
        private void leave() { synchronized (this) { flight--; } }
    }
}
