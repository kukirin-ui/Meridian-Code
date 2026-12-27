package meridian.reach;

import java.io.File;

/** The faults M1.1 repairs. Each check is the one that would have stayed green while the fault was there. */
public final class RepairTest {
    private RepairTest() { }

    public static void all() throws Exception {
        pageOrder();
        delivery();
        gate();
        coreDoesNotBlock();
        deadline();
        rest();
        http();
        journal();
        self();
        dbWords();
    }

    static void pageOrder() {
        PageWatch watch = new PageWatch();
        watch.started(Name.PAGE);
        Run.ok(BridgeGate.refuse(watch.url(), "state", "{}") == null, "load, then the first call, is Reach's own page");
        watch.finished(Name.PAGE);
        Run.ok(BridgeGate.refuse(watch.url(), "state", "{}") == null, "the page is still Reach after it finishes");
        watch.started("https://evil.example/");
        String refused = BridgeGate.refuse(watch.url(), "state", "{}");
        Run.ok(refused != null && refused.indexOf("not Meridian Reach") >= 0, "a foreign page is cleared when it starts");
    }

    static void delivery() throws Exception {
        Delivery.Order checkin = Delivery.order("checkin", "{\"app\":\"stale\"}", "{\"app\":\"reach\",\"at\":2}");
        Run.ok("pub".equals(checkin.method) && "port.tlm.app.reach".equals(checkin.namespace) && checkin.value.indexOf("\"at\":2") >= 0 && checkin.value.indexOf("stale") < 0, "a check-in is published fresh on tlm.app.reach");
        String text = "{\"what\":\"hello\",\"level\":\"info\"}";
        Delivery.Order hand = Delivery.order("handover", text, "{}");
        Run.ok("log".equals(hand.method) && "port.evr.log".equals(hand.namespace) && text.equals(hand.value), "a handover keeps its whole payload on evr.log");
        Delivery.Order unknown = Delivery.order("nope", "{}", "{}");
        Run.ok(unknown.error != null && unknown.error.indexOf("nope") >= 0, "an unknown kind is not a delivery");
        Run.ok(PortGate.log("reach", "evr.log", text) == null, "evr.log accepts what and level");
        Run.ok(PortGate.log("reach", "evr.log", "hello") != null, "evr.log refuses a value that is not JSON");
        Run.ok(PortGate.log("reach", "tlm.app.reach", text) != null, "a log to the check-in port is refused");

        File file = File.createTempFile("reach-deliver", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        FakeCore core = new FakeCore();
        Session session = new Session(store, core, clock);
        core.up = false;
        session.look();
        long queued = store.queue();
        clock.t += 5000L;
        core.up = true;
        Run.ok(session.flush() == queued && queued > 0, "a queued check-in is sent when Core is back");
        FakeCore.Post post = core.posts.get(core.posts.size() - 1);
        Run.ok("pub".equals(post.method) && "port.tlm.app.reach".equals(post.ns) && post.value.indexOf("\"at\":" + clock.now()) >= 0, "the sent check-in is the fresh one");
        session.leave("hello");
        int before = store.queue();
        Run.ok(session.flush() == 0 && store.queue() == before && store.lastError().indexOf("not JSON") >= 0, "Core's refusal keeps the row");
        store.enqueue("nope", "{}");
        session.flush();
        Run.ok(store.lastError().indexOf("nope") >= 0, "an unknown kind stays and says so");
        db.close();
        file.delete();
    }

    static void gate() throws Exception {
        Run.ok(!Session.gateOf(null).known && !Session.gateOf("not json").known && !Session.gateOf("[]").known, "a missing or unreadable suite is not a yes");
        Session.Gate absent = Session.gateOf("{}");
        Run.ok(absent.known && absent.master && !absent.hard, "a valid suite with no master is on");
        Session.Gate hard = Session.gateOf("{\"net\":{\"master\":true,\"hard\":true}}");
        Run.ok(hard.hard && hard.master, "net.hard is recorded beside master");
        File file = File.createTempFile("reach-gate", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        FakeCore core = new FakeCore();
        core.installed = true;
        core.up = false;
        Session session = new Session(store, core, clock);
        store.markCoreSeen();
        String waiting = session.call(Name.PAGE, "state", "{}");
        Run.ok(waiting.indexOf("Waiting for Core's network switch.") >= 0 && waiting.indexOf("Offline by your choice") < 0, "no suite yet says Reach is waiting");
        store.remember("prm.suite", "{{{");
        String bad = session.call(Name.PAGE, "state", "{}");
        Run.ok(bad.indexOf("Waiting for Core's network switch.") >= 0, "an unreadable suite does not open the gate");
        store.remember("prm.suite", "{\"net\":{\"master\":true}}");
        Run.ok(!session.otherMayConnect(), "Core away blocks another app even when the last switch was on");
        core.up = true;
        session.look();
        Run.ok(session.otherMayConnect(), "a live Core with master on lets another app through");
        db.close();
        file.delete();
    }

    static void coreDoesNotBlock() throws Exception {
        File file = File.createTempFile("reach-block", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        store.markCoreSeen();
        FakeCore hung = new FakeCore();
        hung.blockMs = 30000L;
        Session session = new Session(store, hung, clock);
        long t0 = System.nanoTime();
        String doc = session.call(Name.PAGE, "state", "{}");
        long ms = (System.nanoTime() - t0) / 1000000L;
        Run.ok(ms < 100 && doc.indexOf("\"screen\":\"home\"") >= 0, "a Core that never answers still gives the state within 100 ms");
        db.close();
        file.delete();
    }

    static void deadline() {
        long t0 = System.nanoTime();
        boolean done = CoreLook.finish(new Runnable() {
            public void run() { try { Thread.sleep(30000L); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
        }, CoreLook.DEADLINE_MS);
        long ms = (System.nanoTime() - t0) / 1000000L;
        Run.ok(!done && ms >= CoreLook.DEADLINE_MS && ms < 800, "a look gives up at 400 ms");
    }

    static void rest() {
        Rest rest = new Rest();
        rest.left(1000L);
        Run.ok(!rest.due(1000L + Rest.FREE_MS - 1), "the page stays for just under 4 s");
        Run.ok(rest.due(1000L + Rest.FREE_MS), "the page is due 4 s after it leaves");
        rest.free();
        Run.ok(rest.gone() && !rest.due(1000L + Rest.FREE_MS + 1), "a freed page is not freed twice");
        rest.back(9000L);
        Run.ok(!rest.gone() && !rest.due(9000L + Rest.FREE_MS), "coming back keeps the page");
    }

    static void http() {
        HttpDeadline deadline = new HttpDeadline(0L, 10000);
        Run.ok(deadline.remaining(5000000000L) == 5000, "half the deadline is left for the rest of the call");
        Run.ok(deadline.expired(10000000000L), "the whole call shares one deadline");
        Run.ok(HttpLimit.tooBig(HttpLimit.MAX) == null && HttpLimit.tooBig(HttpLimit.MAX + 1).indexOf("larger than") >= 0, "too large is an error, not a short success");
        Run.ok("No network.".equals(HttpFault.words("ConnectException", "failed")), "no network is said in words");
        Run.ok("No such host.".equals(HttpFault.words("UnknownHostException", "x")), "an unknown host is said in words");
        Run.ok("The connection timed out.".equals(HttpFault.words("SocketTimeoutException", "x")), "a timeout is said in words");
        Run.ok("The certificate was not accepted.".equals(HttpFault.words("SSLHandshakeException", "x")), "a certificate failure is said in words");
        Run.ok(DbWords.failed(null).indexOf("could not open its database") >= 0, "a database that does not open is a sentence");
    }

    static void journal() throws Exception {
        Run.ok(Store.JOURNAL_KEEP == 10000 && Store.JOURNAL_DAYS == 90, "the journal keeps 10,000 lines or 90 days");
        Run.ok(Session.when(0L).length() == 16, "a journal time is a clock time");
        File file = File.createTempFile("reach-journal", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        for (int i = 0; i < 25; i++) store.journal("chat", "example.com", 1, 2, "200");
        Run.ok(store.journal().size() == 20 && store.journalCount() == 25, "the screen reads 20 lines, not the whole journal");
        store.writeJournal("chat", "example.com", 1, 2, "200", 3, 90L * Name.DAY_MS);
        Run.ok(store.journalCount() == 3, "the journal drops lines past its bound");
        clock.t += 91L * Name.DAY_MS;
        store.journal("chat", "example.com", 1, 2, "200");
        Run.ok(store.journalCount() == 1, "a line older than 90 days is dropped");
        db.close();
        file.delete();
    }

    static void self() throws Exception {
        File file = File.createTempFile("reach-self", ".db");
        ManualClock clock = new ManualClock();
        JdbcDb db = new JdbcDb(file.getPath());
        Store store = new Store(db, clock);
        store.open();
        FakeCore core = new FakeCore();
        Session session = new Session(store, core, clock);
        session.open();
        String doc = session.call(Name.PAGE, "self", "{}");
        Run.ok(doc.indexOf("Passed. The database opens and writes.") >= 0, "self-test writes the database");
        Run.ok(doc.indexOf("Passed. Core answered in ") >= 0, "self-test times Core");
        Run.ok(doc.indexOf("Passed. The offline gate refuses.") >= 0, "self-test tries the offline gate");
        Run.ok(doc.indexOf("Passed. The bridge refuses a foreign page.") >= 0, "self-test tries a foreign page");
        db.close();
        file.delete();
    }

    static void dbWords() {
        Run.ok(DbWords.failed("").indexOf("no reason") >= 0, "an empty database error still has words");
    }
}
