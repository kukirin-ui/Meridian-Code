package meridian.reach;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/** The skeleton's brain: Core present or away, the outbox, and the document the page paints. */
public final class Session {
    private final Store store;
    private final CoreBus bus;
    private final Clock clock;
    private final Net net;

    public Session(Store store, CoreBus bus, Clock clock) {
        this.store = store; this.bus = bus; this.clock = clock; this.net = new Net(store, clock);
    }
    public Store store() { return store; }
    public Net net() { return net; }

    public int open() {
        if (bus.installed() && bus.up()) {
            remember("prm.suite"); remember("prm.theme"); remember("tlm.phone");
            store.markCoreSeen();
            String body = checkIn(true);
            String why = bus.publish("tlm.app.reach", body);
            if (why != null) {
                store.setting("last_error", why);
                if (!store.hasOp("checkin")) store.enqueue("checkin", body);
            }
        } else if (bus.installed() || store.seenCore()) {
            if (!store.hasOp("checkin")) store.enqueue("checkin", checkIn(false));
        }
        return flush();
    }

    /** A row written while Core is away. Delivery waits for flush. */
    public long leave(String payload) { return store.enqueue("handover", payload); }

    public int flush() {
        if (!bus.up()) return 0;
        int n = 0;
        List<Store.Outbox> due = store.due(clock.now());
        for (int i = 0; i < due.size(); i++) {
            if (!bus.up()) break;
            Store.Outbox row = due.get(i);
            String why = bus.deliver(row.op, "id:" + row.id + "\n" + row.payload);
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
        if ("self".equals(method)) return document("self");
        if ("back".equals(method) || "state".equals(method)) return document("home");
        if ("clearJournal".equals(method)) { store.clearJournal(); return document("home"); }
        if ("net".equals(method)) {
            boolean on = readOn(args);
            store.appNet(on);
            return document("home");
        }
        if ("openCore".equals(method)) {
            if (!bus.installed()) return needDoc();
            return document("home").replace("\"launch\":\"\"", "\"launch\":\"" + Name.CORE_PKG + "\"");
        }
        return BridgeGate.err("Reach does not do that.");
    }

    public String ask(String caller, String body) { return new Asks(store, online()).answer(caller, body); }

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
        String json = live("prm.suite");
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

    private String live(String port) {
        if (bus.installed() && bus.up()) {
            String json = bus.read(port);
            if (json != null) return json;
        }
        return store.remembered(port);
    }

    private boolean online() {
        boolean[] net = netFlags();
        return store.appNet() && net[0] && !net[1];
    }

    /** master, hard. Absent master means on. Absent hard means off. That is how prm.suite reads. */
    @SuppressWarnings("unchecked")
    private boolean[] netFlags() {
        boolean master = true, hard = false;
        String json = live("prm.suite");
        if (json == null) return new boolean[] { master, hard };
        try {
            Object o = Json.parse(json);
            if (o instanceof Map) {
                Object net = ((Map<String, Object>) o).get("net");
                if (net instanceof Map) {
                    Object m = ((Map<String, Object>) net).get("master");
                    Object h = ((Map<String, Object>) net).get("hard");
                    if (Boolean.FALSE.equals(m)) master = false;
                    if (Boolean.TRUE.equals(h)) hard = true;
                }
            }
        } catch (RuntimeException ignored) { /* keep the safe defaults */ }
        return new boolean[] { master, hard };
    }

    private String document(String screen) {
        boolean installed = bus.installed();
        boolean up = installed && bus.up();
        if ("need".equals(screen) || (!installed && !store.seenCore())) return needDoc();
        Map<String, Object> doc = new LinkedHashMap<String, Object>();
        boolean on = online();
        doc.put("screen", "self".equals(screen) ? "self" : "home");
        doc.put("title", Name.TITLE);
        doc.put("banner", on ? "" : "Offline by your choice");
        doc.put("lead", up ? "" : "Core is away. What you see was saved on this phone.");
        doc.put("launch", "");
        List<Object> rows = new ArrayList<Object>();
        rows.add(row(up ? "ok" : "bad", "Core", up ? "Here." : "Away. " + age()));
        rows.add(row(on ? "ok" : "warn", "Network", on ? "Ready. Nothing is sent until you allow it." : "Offline by your choice."));
        rows.add(row("dim", "Accounts", "Sign-in is not built yet."));
        rows.add(row(store.queue() == 0 ? "ok" : "warn", "Queue", store.queue() + " waiting."));
        String err = store.lastError();
        rows.add(row(err.length() == 0 ? "dim" : "bad", "Last error", err.length() == 0 ? "None." : err));
        doc.put("rows", rows);
        doc.put("journal", journal());
        doc.put("self", selfLines());
        List<Object> actions = new ArrayList<Object>();
        if ("self".equals(screen)) actions.add(action("back", "Back"));
        else {
            actions.add(action("self", "Self-Test"));
            actions.add(action("clearJournal", "Delete journal"));
            actions.add(action("net", store.appNet() ? "Turn network off" : "Turn network on"));
        }
        doc.put("actions", actions);
        doc.put("netOn", Boolean.valueOf(store.appNet()));
        return Json.json(doc);
    }

    private String needDoc() {
        Map<String, Object> doc = new LinkedHashMap<String, Object>();
        doc.put("screen", "need");
        doc.put("title", Name.TITLE);
        doc.put("banner", "");
        doc.put("lead", "Meridian Core is not installed. Reach is one part of Meridian, and it cannot run without it.");
        doc.put("rows", new ArrayList<Object>());
        doc.put("journal", new ArrayList<Object>());
        doc.put("self", selfLines());
        List<Object> actions = new ArrayList<Object>();
        actions.add(action("openCore", "Get Meridian Core"));
        doc.put("actions", actions);
        doc.put("launch", "");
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
        for (int i = 0; i < rows.size() && i < 20; i++) {
            Store.JournalRow r = rows.get(i);
            Map<String, Object> m = new LinkedHashMap<String, Object>();
            m.put("caller", r.caller); m.put("host", r.host); m.put("up", Long.valueOf(r.up)); m.put("down", Long.valueOf(r.down)); m.put("result", r.result);
            out.add(m);
        }
        return out;
    }

    public static List<String> selfLines() {
        List<String> lines = new ArrayList<String>();
        lines.add("The page, the database and the journal are in this build.");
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
