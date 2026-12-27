package meridian.reach;

import java.io.File;

public final class CoreTest {
    private CoreTest() { }
    static Session open(FakeCore core, Store store, ManualClock clock) {
        Session session = new Session(store, core, clock);
        return session;
    }

    public static void all() throws Exception {
        File file = File.createTempFile("reach-core", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        FakeCore missing = new FakeCore();
        missing.installed = false;
        Session alone = open(missing, store, clock);
        Run.ok(alone.open() == 0 && store.queue() == 0, "with no Core, nothing is queued for another app");
        String need = alone.call(Name.PAGE, "state", "{}");
        Run.ok(need.indexOf("\"screen\":\"need\"") >= 0 && need.indexOf("not installed") >= 0, "the screen says Core is needed");
        Run.ok(need.indexOf("Get Meridian Reach") < 0 && need.indexOf("Get Meridian Core") >= 0, "there is one button, and it gets Core");

        FakeCore core = new FakeCore();
        core.ports.put("prm.suite", "{\"helpers\":{\"reach\":true},\"net\":{\"master\":true,\"hard\":false}}");
        Session session = open(core, store, clock);
        session.open();
        Run.ok(store.seenCore() && core.ports.get("tlm.app.reach").indexOf("\"app\":\"reach\"") >= 0, "check-in names Reach");
        Run.ok(store.queue() == 0, "a live Core takes the check-in at once");

        core.up = false;
        long id = session.leave("hello");
        Run.ok(id > 0 && store.queue() == 1 && session.flush() == 0 && core.got.isEmpty(), "a write while Core is away stays in the outbox");
        core.up = true;
        Run.ok(session.flush() == 1 && session.flush() == 0 && core.got.size() == 1, "the row is handed over once");

        core.ports.put("prm.suite", "{\"helpers\":{\"reach\":false},\"net\":{\"master\":false}}");
        String home = session.call(Name.PAGE, "state", "{}");
        Run.ok(home.indexOf("Offline by your choice") >= 0, "the screen says offline by your choice");
        clock.t += 90000L;
        core.up = false;
        String away = session.call(Name.PAGE, "state", "{}");
        Run.ok(away.indexOf("Core is away") >= 0 && away.indexOf("1 min ago") >= 0, "Core away shows how old the local copy is");
        Run.ok(away.indexOf("Sign-in is not built yet") >= 0, "the screen does not pretend sign-in works");
        db.close();
        file.delete();
    }
}
