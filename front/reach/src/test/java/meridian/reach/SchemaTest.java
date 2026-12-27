package meridian.reach;

import java.io.File;

public final class SchemaTest {
    private SchemaTest() { }
    public static void all() throws Exception {
        File dir = new File(System.getProperty("java.io.tmpdir"), "reach-tests");
        dir.mkdirs();
        File file = new File(dir, "schema-" + System.nanoTime() + ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Run.ok(Schema.version(db) == 1, "an empty file becomes version 1");
        Run.ok("wal".equalsIgnoreCase(String.valueOf(db.query("PRAGMA journal_mode").get(0)[0])), "journal is WAL");
        Run.ok(((Number) db.query("PRAGMA synchronous").get(0)[0]).longValue() == 1, "synchronous is NORMAL");
        Run.ok(((Number) db.query("PRAGMA foreign_keys").get(0)[0]).longValue() == 1, "foreign keys are on");
        Run.ok(((Number) db.query("PRAGMA busy_timeout").get(0)[0]).longValue() == 5000, "busy timeout is 5000");
        Run.ok(store.services() == 8 && store.readyServices() == 0, "eight services, none of them ready");
        store.open();
        Run.ok(store.services() == 8, "opening again does not migrate twice");
        try {
            db.exec("INSERT INTO secret(account_id,kind,cipher,updated_at) VALUES(99,'refresh',X'00',1)");
            Run.ok(false, "a secret without an account is refused");
        } catch (IllegalStateException e) { Run.ok(true, "a secret without an account is refused"); }
        store.putBlob("aa", 800, clock.now());
        store.putBlob("bb", 800, clock.now() - 10);
        store.putItem("github", "pinned-1", "keep", "pinned", "bb");
        store.evictTo(800);
        Run.ok(!store.blobExists("aa") && store.blobExists("bb"), "a pinned blob is kept and the other is dropped");
        Run.ok(!store.quickCheck(false), "quick_check waits until the phone is charging");
        Run.ok(store.quickCheck(true), "quick_check runs while charging");
        Run.ok(!store.quickCheck(true), "quick_check does not run again the same day");
        clock.t += Name.DAY_MS + 1;
        Run.ok(store.quickCheck(true), "quick_check runs again the next day");
        db.exec("PRAGMA user_version=2");
        try { new Store(db, clock).open(); Run.ok(false, "a future version is refused"); }
        catch (IllegalStateException e) { Run.ok(e.getMessage().indexOf("version 2") >= 0, "a future version is refused"); }
        db.close();
        JdbcDb again = new JdbcDb(file.getPath());
        again.exec("PRAGMA user_version=1");
        Store second = new Store(again, clock);
        second.open();
        Run.ok(second.services() == 8, "a second connection sees the same database");
        again.close();
        file.delete();
    }
}
