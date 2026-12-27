package meridian.reach;

import java.io.File;

public final class GrantTest {
    private GrantTest() { }
    public static void all() throws Exception {
        File file = File.createTempFile("reach-grant", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        Run.ok("ask".equals(store.grant("chat", "github")), "a missing grant is ask");
        store.grant("chat", "github", "never");
        Run.ok("never".equals(store.grant("chat", "github")), "never sticks");
        store.grant("chat", "github", "always");
        Run.ok("always".equals(store.grant("chat", "github")), "always sticks");
        store.journal("chat", "api.github.com", 3, 9, "200");
        Run.ok(store.journal().size() == 1 && "api.github.com".equals(store.journal().get(0).host), "a journal row keeps the host");
        Run.ok(store.clearJournal() == 1 && store.journal().isEmpty(), "a journal row can be deleted");
        try { store.grant("chat", "github", "sometimes"); Run.ok(false, "a grant has three values"); }
        catch (IllegalArgumentException e) { Run.ok(true, "a grant has three values"); }
        try { store.journal("chat", "api.github.com/secret", 0, 0, "200"); Run.ok(false, "the journal refuses a path"); }
        catch (IllegalArgumentException e) { Run.ok(true, "the journal refuses a path"); }
        db.close();
        file.delete();
    }
}
