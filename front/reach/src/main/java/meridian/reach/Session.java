package meridian.reach;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * The skeleton's brain. The page is answered from this phone's database. Core is asked on another
 * thread, and a call never waits for it.
 */
public final class Session {
    /** What a stored prm.suite means. Unknown or unreadable is not "on". Absent master, in a valid suite, is on. */
    public static final class Gate {
        public final boolean known, master, hard;
        public Gate(boolean known, boolean master, boolean hard) { this.known = known; this.master = master; this.hard = hard; }
    }

    private final Store store;
    private final CoreBus bus;
    private final Clock clock;
    private final Net net;
    private volatile boolean asked, installed, up, late, lookDone;
    private volatile long coreMs;
    private volatile String screen = "home";

    public Session(Store store, CoreBus bus, Clock clock) {
        this.store = store; this.bus = bus; this.clock = clock; this.net = new Net(store, clock);
    }
    public Store store() { return store; }
    public Net net() { return net; }

    private final Object lookLock = new Object();

    /** Package manager only. Quick, and asked before any provider, so a slow Core is not called "missing". */
    public void noteInstalled() {
        boolean inst = bus.installed();
        synchronized (lookLock) {
            installed = inst;
            asked = true;
            if (!inst) { up = false; lookDone = true; late = false; }
        }
    }

    public boolean installedNow() { return installed; }

    /** True when the last look found Core answering. */
    public boolean here() { synchronized (lookLock) { return up; } }

    /** Another look is still coming. The screen keeps saying Core is starting. */
    public void stillStarting() {
        synchronized (lookLock) {
            if (up) return;
            lookDone = false;
            late = false;
            asked = true;
        }
    }

    /** Talks to Core. Call it only from the look thread. The page does not call this. */
    public void look() {
        long t0 = System.nanoTime();
        try {
            boolean inst = bus.installed();
            boolean alive = inst && bus.up();
            if (alive) {
                remember("prm.suite"); remember("prm.theme"); remember("tlm.phone");
                store.markCoreSeen();
                String body = checkIn(true);
                String why = bus.publish("tlm.app.reach", body);
                if (why != null) {
                    store.setting("last_error", why);
                    if (!store.hasOp("checkin")) store.enqueue("checkin", body);
                }
                flush();
            } else if (inst || store.seenCore()) {
                if (!store.hasOp("checkin")) store.enqueue("checkin", checkIn(false));
            }
            synchronized (lookLock) {
                installed = inst;
                up = alive;
                late = false;
                coreMs = (System.nanoTime() - t0) / 1000000L;
                asked = true;
                lookDone = true;
            }
        } catch (RuntimeException e) {
            synchronized (lookLock) {
                up = false;
                late = false;
                asked = true;
                lookDone = true;
                coreMs = (System.nanoTime() - t0) / 1000000L;
            }
            store.setting("last_error", "Core could not be read. " + (e.getMessage() == null ? "" : e.getMessage()));
        }
    }

    /** The look did not finish. It does not decide that Core is missing. */
    public void markLate() {
        synchronized (lookLock) {
            if (lookDone) return;
            late = true;
            asked = true;
            up = false;
            coreMs = CoreLook.DEADLINE_MS;
        }
    }

    public int open() { look(); return flush(); }

    /** A row written while Core is away. Delivery waits for flush. */
    public long leave(String payload) { return store.enqueue("handover", payload); }

    public int flush() {
        if (!bus.up()) return 0;
        int n = 0;
        List<Store.Outbox> due = store.due(clock.now());
        for (int i = 0; i < due.size(); i++) {
            Store.Outbox row = due.get(i);
            Delivery.Order order = Delivery.order(row.op, row.payload, checkIn(true));
            if (order.error != null) {
                store.fail(row.id, order.error, clock.now() + Name.DAY_MS);
                store.setting("last_error", order.error);
                continue;
            }
            String why = bus.post(row.id, order.method, order.namespace, order.value);
            if (why != null) { store.fail(row.id, why, clock.now() + 1000L); store.setting("last_error", why); break; }
            store.sent(row.id);
            if ("checkin".equals(row.op)) store.setting("last_error", "");
            n++;
        }
        return n;
    }

    public String call(String pageUrl, String method, String args) {
        String refused = BridgeGate.refuse(pageUrl, method, args);
        if (refused != null) return refused;
        if ("self".equals(method)) { screen = "self"; return document("self", ""); }
        if ("back".equals(method)) { screen = "home"; return document(showNeed() ? "need" : "home", ""); }
        if ("state".equals(method)) {
            if (showNeed()) return needDoc("");
            if ("self".equals(screen)) return document("self", "");
            return document("home", "");
        }
        if ("clearJournal".equals(method)) { store.clearJournal(); return document("home", ""); }
        if ("net".equals(method)) {
            boolean on = readOn(args);
            store.appNet(on);
            return document("home", "");
        }
        if ("openCore".equals(method)) {
            if (!asked || starting()) return document("home", "");
            if (!installed) return needDoc(Name.CORE_RELEASES);
            return document("home", Name.CORE_PKG);
        }
        if ("again".equals(method)) {
            stillStarting();
            if (showNeed()) return needDoc("");
            return document("home", "");
        }
        return BridgeGate.err("Reach does not do that.");
    }

    public String ask(String caller, String body) { return new Asks(store, reachOnline()).answer(caller, body); }

    private boolean showNeed() { return asked && !installed; }
    private boolean starting() { return !lookDone && (!asked || installed); }

    private String lead() {
        if (starting()) return "Core is starting.";
        if (up) return "";
        if (installed) return "Core is away. What you see was saved on this phone.";
        return "";
    }

    private String coreWords() {
        if (starting()) return "Core is starting.";
        if (up) return "Here.";
        if (!installed) return "Not installed.";
        return "Away. " + age();
    }

    private boolean readOn(String args) {
        try {
            Object o = Json.parse(args == null || args.length() == 0 ? "{}" : args);
            if (o instanceof Map && ((Map<?, ?>) o).get("on") instanceof Boolean) return ((Boolean) ((Map<?, ?>) o).get("on")).booleanValue();
        } catch (RuntimeException ignored) { /* a bad switch leaves the previous one */ }
        return store.appNet();
    }

    private void remember(String port) {
        String json = bus.read(port);
        if (json != null) store.remember(port, json);
    }

    private String checkIn(boolean active) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("app", Name.APP);
        m.put("v", Name.VERSION);
        m.put("at", Long.valueOf(clock.now()));
        m.put("topo", Name.TOPO);
        m.put("helper", Boolean.valueOf(helperOn()));
        m.put("active", Boolean.valueOf(active));
        m.put("mods", new ArrayList<Object>());
        m.put("miss", new ArrayList<Object>());
        return Json.json(m);
    }

    @SuppressWarnings("unchecked")
    private boolean helperOn() {
        String json = store.remembered("prm.suite");
        if (json == null) return true;
        try {
            Object o = Json.parse(json);
            if (!(o instanceof Map)) return true;
            Object helpers = ((Map<String, Object>) o).get("helpers");
            if (!(helpers instanceof Map)) return true;
            Object reach = ((Map<String, Object>) helpers).get("reach");
            if (reach instanceof Boolean) return ((Boolean) reach).booleanValue();
        } catch (RuntimeException ignored) { /* an unreadable suite does not invent an off switch */ }
        return true;
    }

    /** No valid suite, or one that cannot be read, means no connection. net.hard wins. Absent master means on. */
    @SuppressWarnings("unchecked")
    public static Gate gateOf(String json) {
        if (json == null) return new Gate(false, false, false);
        try {
            Object o = Json.parse(json);
            if (!(o instanceof Map)) return new Gate(false, false, false);
            boolean master = true, hard = false;
            Object net = ((Map<String, Object>) o).get("net");
            if (net instanceof Map) {
                Object m = ((Map<String, Object>) net).get("master");
                Object h = ((Map<String, Object>) net).get("hard");
                if (Boolean.FALSE.equals(m)) master = false;
                if (Boolean.TRUE.equals(h)) hard = true;
            }
            return new Gate(true, master, hard);
        } catch (RuntimeException e) { return new Gate(false, false, false); }
    }

    private boolean reachOnline() {
        Gate g = gateOf(store.remembered("prm.suite"));
        return store.appNet() && g.known && g.master && !g.hard;
    }

    /** Another app gets a connection only while Core is here to confirm the switch. */
    public boolean otherMayConnect() { return up && reachOnline(); }

    private String document(String screenName, String launch) {
        if ("need".equals(screenName) || showNeed()) return needDoc(launch);
        Gate g = gateOf(store.remembered("prm.suite"));
        boolean on = store.appNet() && g.known && g.master && !g.hard;
        String banner = !g.known ? "Waiting for Core's network switch." : (on ? "" : "Offline by your choice");
        String netWords = !g.known ? "Waiting for Core's network switch." : (on ? "Ready. Nothing is sent until you allow it." : "Offline by your choice.");
        Map<String, Object> doc = new LinkedHashMap<String, Object>();
        doc.put("screen", "self".equals(screenName) ? "self" : "home");
        doc.put("title", Name.TITLE);
        doc.put("banner", banner);
        doc.put("lead", lead());
        doc.put("launch", launch == null ? "" : launch);
        List<Object> rows = new ArrayList<Object>();
        rows.add(row(up ? "ok" : (starting() ? "warn" : "bad"), "Core", coreWords()));
        rows.add(row(on ? "ok" : "warn", "Network", netWords));
        rows.add(row("dim", "Accounts", "Sign-in is not built yet."));
        rows.add(row(store.queue() == 0 ? "ok" : "warn", "Queue", store.queue() + " waiting."));
        String err = store.lastError();
        rows.add(row(err.length() == 0 ? "dim" : "bad", "Last error", err.length() == 0 ? "None." : err));
        doc.put("rows", rows);
        doc.put("journal", journal());
        doc.put("journalNote", Name.JOURNAL_NOTE);
        doc.put("self", "self".equals(screenName) ? selfReport() : new ArrayList<String>());
        List<Object> actions = new ArrayList<Object>();
        if ("self".equals(screenName)) actions.add(action("back", "Back"));
        else {
            if (asked && installed && !up && !starting()) actions.add(action("again", "Look again"));
            actions.add(action("self", "Self-Test"));
            actions.add(action("clearJournal", "Delete journal"));
            actions.add(action("net", store.appNet() ? "Turn network off" : "Turn network on"));
        }
        doc.put("actions", actions);
        doc.put("netOn", Boolean.valueOf(store.appNet()));
        return Json.json(doc);
    }

    private String needDoc(String launch) {
        Map<String, Object> doc = new LinkedHashMap<String, Object>();
        doc.put("screen", "need");
        doc.put("title", Name.TITLE);
        String lead = "Meridian Core is not installed. Reach is one part of Meridian, and it cannot run without it.";
        doc.put("banner", "");
        doc.put("lead", lead);
        doc.put("rows", new ArrayList<Object>());
        doc.put("journal", new ArrayList<Object>());
        doc.put("journalNote", "");
        doc.put("self", new ArrayList<Object>());
        List<Object> actions = new ArrayList<Object>();
        actions.add(action("openCore", "Get Meridian Core"));
        doc.put("actions", actions);
        doc.put("launch", launch == null ? "" : launch);
        doc.put("netOn", Boolean.TRUE);
        return Json.json(doc);
    }

    private String age() {
        long at = store.rememberedAt("prm.suite");
        if (at <= 0) at = store.rememberedAt("tlm.phone");
        if (at <= 0) return "No local copy yet.";
        long sec = Math.max(0, (clock.now() - at) / 1000L);
        if (sec < 60) return "Local copy from " + sec + " s ago.";
        return "Local copy from " + (sec / 60L) + " min ago.";
    }

    private List<Object> journal() {
        List<Object> out = new ArrayList<Object>();
        List<Store.JournalRow> rows = store.journal();
        for (int i = 0; i < rows.size(); i++) {
            Store.JournalRow r = rows.get(i);
            Map<String, Object> m = new LinkedHashMap<String, Object>();
            m.put("at", Long.valueOf(r.at));
            m.put("when", when(r.at));
            m.put("caller", r.caller); m.put("host", r.host); m.put("up", Long.valueOf(r.up)); m.put("down", Long.valueOf(r.down)); m.put("result", r.result);
            out.add(m);
        }
        return out;
    }

    /** Clock time the owner can read. The date is local to the phone. */
    public static String when(long at) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        return String.format(Locale.ROOT, "%04d-%02d-%02d %02d:%02d",
            Integer.valueOf(c.get(Calendar.YEAR)), Integer.valueOf(c.get(Calendar.MONTH) + 1), Integer.valueOf(c.get(Calendar.DAY_OF_MONTH)),
            Integer.valueOf(c.get(Calendar.HOUR_OF_DAY)), Integer.valueOf(c.get(Calendar.MINUTE)));
    }

    /** Runs the four checks. Each line says passed, or what failed. */
    public List<String> selfReport() {
        List<String> lines = new ArrayList<String>();
        try {
            String token = "t" + clock.now();
            store.setting("self.test", token);
            lines.add(token.equals(store.setting("self.test")) ? "Passed. The database opens and writes." : "Failed. The database did not keep the write.");
        } catch (RuntimeException e) {
            lines.add("Failed. The database did not open. " + (e.getMessage() == null ? "" : e.getMessage()));
        }
        if (!asked || starting()) lines.add("Core is starting.");
        else if (!installed) lines.add("Failed. Core is not installed. Asked in " + coreMs + " ms.");
        else if (!up) lines.add("Failed. Core is not answering. Asked in " + coreMs + " ms.");
        else lines.add("Passed. Core answered in " + coreMs + " ms.");
        final boolean[] opened = new boolean[] { false };
        Net.Transport trap = new Net.Transport() {
            public Net.Response exchange(String method, String url, byte[] body, int deadlineMs) { opened[0] = true; return new Net.Response(200, new byte[0], null); }
        };
        Net.Result blocked = net.call("chat", "github", "GET", "https://example.com/a", null, trap, false, false, false);
        if (!opened[0] && !blocked.sent) lines.add("Passed. The offline gate refuses. " + blocked.why);
        else lines.add("Failed. The offline gate allowed a connection.");
        String foreign = BridgeGate.refuse("https://evil.example/", "state", "{}");
        if (foreign != null && foreign.indexOf("not Meridian Reach") >= 0) lines.add("Passed. The bridge refuses a foreign page.");
        else lines.add("Failed. The bridge accepted a foreign page.");
        lines.add("Sign-in is not built yet.");
        lines.add("Files are not built yet.");
        lines.add("Share and clipboard are not built yet.");
        lines.add("Databases are not built yet.");
        lines.add("Sync is not built yet.");
        lines.add("Automations are not built yet.");
        return lines;
    }

    private static Map<String, Object> row(String dot, String name, String words) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("dot", dot); m.put("name", name); m.put("words", words); return m;
    }
    private static Map<String, Object> action(String id, String label) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("id", id); m.put("label", label); return m;
    }
}
