package meridian.reach;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** The faults that came in with M1.1's deadline. */
public final class M12Test {
    private M12Test() { }

    public static void all() throws Exception {
        lateCore();
        oneLook();
        providers();
    }

    static void lateCore() throws Exception {
        File file = File.createTempFile("reach-late", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        FakeCore core = new FakeCore();
        core.upDelayMs = 1500L;
        Session session = new Session(store, core, clock);
        session.noteInstalled();
        final List<String> docs = new ArrayList<String>();
        docs.add(session.call(Name.PAGE, "state", "{}"));
        final int[] tells = new int[] { 0 };
        LookLane lane = new LookLane();
        lane.request(new Runnable() { public void run() { session.look(); } },
            new Runnable() { public void run() {
                session.markLate();
                synchronized (docs) { tells[0]++; docs.add(session.call(Name.PAGE, "state", "{}")); }
            } },
            new Runnable() { public void run() {
                synchronized (docs) { tells[0]++; docs.add(session.call(Name.PAGE, "state", "{}")); }
            } },
            CoreLook.DEADLINE_MS);
        long end = System.currentTimeMillis() + 4000L;
        while (System.currentTimeMillis() < end) {
            synchronized (docs) { if (tells[0] >= 2) break; }
            Thread.sleep(30L);
        }
        int n;
        String first, last;
        boolean saidMissing = false;
        synchronized (docs) {
            n = tells[0];
            first = docs.get(0);
            last = docs.get(docs.size() - 1);
            for (int i = 0; i < docs.size(); i++) if (docs.get(i).indexOf("not installed") >= 0) saidMissing = true;
        }
        Run.ok(n == 2, "a Core that answers after 1,500 ms tells the page twice");
        Run.ok(first.indexOf("Core is starting.") >= 0, "while Core starts the screen says so");
        Run.ok(last.indexOf("Here.") >= 0, "the late answer ends at Here");
        Run.ok(!saidMissing, "not installed is never said while Core is there");
        db.close();
        file.delete();
    }

    static void oneLook() throws Exception {
        File file = File.createTempFile("reach-one", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        FakeCore hung = new FakeCore();
        hung.blockMs = 20000L;
        Session session = new Session(store, hung, clock);
        session.noteInstalled();
        LookLane lane = new LookLane();
        Runnable work = new Runnable() { public void run() { session.look(); } };
        Runnable quiet = new Runnable() { public void run() { } };
        for (int i = 0; i < 10; i++) lane.request(work, quiet, quiet, CoreLook.DEADLINE_MS);
        Thread.sleep(200L);
        Run.ok(lane.workers() == 1, "ten starts with a hanging Core run one look");
        Run.ok(lane.remembered() && lane.running(), "a start while a look runs is remembered once");
        db.close();
        file.delete();
    }

    static void providers() {
        final boolean[] standby = new boolean[] { false };
        ProviderOrder.Answer yes = ProviderOrder.choose(reply("v", false, 0), count(standby, "s"), 400);
        Run.ok(yes.answered && "core".equals(yes.which) && "v".equals(yes.value) && !standby[0], "an answer stays on Core");
        ProviderOrder.Answer refused = ProviderOrder.choose(new ProviderOrder.Call() {
            public ProviderOrder.Answer ask() { return new ProviderOrder.Answer(true, "no", null, ""); }
        }, count(standby, "s"), 400);
        Run.ok(refused.answered && "no".equals(refused.err) && "core".equals(refused.which) && !standby[0], "a refusal is an answer");
        standby[0] = false;
        ProviderOrder.Answer missing = ProviderOrder.choose(new ProviderOrder.Call() {
            public ProviderOrder.Answer ask() { return ProviderOrder.Answer.none(); }
        }, count(standby, "from-standby"), 400);
        Run.ok(!standby[0] == false && "standby".equals(missing.which) && "from-standby".equals(missing.value), "a null from Core asks the stand-in");
        standby[0] = false;
        ProviderOrder.Answer thrown = ProviderOrder.choose(new ProviderOrder.Call() {
            public ProviderOrder.Answer ask() { throw new IllegalStateException("dead"); }
        }, count(standby, "from-standby"), 400);
        Run.ok("standby".equals(thrown.which) && "from-standby".equals(thrown.value), "a throw from Core asks the stand-in");
        standby[0] = false;
        long t0 = System.currentTimeMillis();
        ProviderOrder.Answer hung = ProviderOrder.choose(new ProviderOrder.Call() {
            public ProviderOrder.Answer ask() {
                try { Thread.sleep(20000L); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                return new ProviderOrder.Answer(true, null, "too-late", "");
            }
        }, count(standby, "from-standby"), 400);
        long ms = System.currentTimeMillis() - t0;
        Run.ok(standby[0] && "standby".equals(hung.which) && "from-standby".equals(hung.value) && ms < 1200, "a hang gives the stand-in its own 400 ms");
    }

    private static ProviderOrder.Call reply(final String value, final boolean fail, final long sleep) {
        return new ProviderOrder.Call() {
            public ProviderOrder.Answer ask() {
                if (sleep > 0) { try { Thread.sleep(sleep); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
                if (fail) throw new IllegalStateException("dead");
                return new ProviderOrder.Answer(true, null, value, "");
            }
        };
    }

    private static ProviderOrder.Call count(final boolean[] flag, final String value) {
        return new ProviderOrder.Call() {
            public ProviderOrder.Answer ask() { flag[0] = true; return new ProviderOrder.Answer(true, null, value, ""); }
        };
    }
}
