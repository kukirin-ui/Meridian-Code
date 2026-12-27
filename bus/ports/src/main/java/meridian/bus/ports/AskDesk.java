package meridian.bus.ports;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BooleanSupplier;
import java.util.function.LongSupplier;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * One engine's ask from an app that does not have that engine (kernel/page MeridianEngines, whose reply form this keeps:
 * run, state, verdict, output, evidence, used, why). Core is the desk between them:
 *   1. the sender must be a family app Android named (no name, no answer); the ask must be one of conf/ports.json "asks"
 *   2. Core answers it itself when a part of Core registered for it (local) and can do it with this input
 *   3. else the app that has the engine gets it on cmd.ask.APP, if its page takes it within TAKE_MS: that is the only
 *      test of "is it running" that cannot be wrong. Not taken: Core has that app start its engine page, which has no
 *      screen (Host), and hands the ask over anew. Only when that cannot be done the reply says what to open
 *   4. a stop and the time limit reach that app (ask-stop); an answer counts only from the app that got the ask
 * The texts are bounded (MAX_CHARS) and masked by the family's one masker both ways: the asking page set its own secrets
 * aside before (meridian-bus.js), this is the second lock. AT_ONCE asks are out at a time; the next ones wait for their turn ({@link Doors}).
 * Plain Java; the ports themselves are Line (src/android AskLine).
 */
public final class AskDesk {
    public static final int MAX_CHARS = 200_000, AT_ONCE = 8, WAITING = 8, SHARE = 5;
    public static final long TAKE_MS = 5_000, LOOK_MS = 200, MAX_S = 6 * 3600;
    /** how often an ask is handed over anew while the engine page starts: a page drops an ask older than 15 s (meridian-bus.js) */
    public static final int STARTS = 5;

    /** the ask ports */
    public interface Line {
        /** puts json on cmd.ask.APP; null when it is there, else why not */
        String send(String app, String json);
        /** removes this ask from cmd.ask.APP; true when it was still there (the app's page never took it) */
        boolean withdraw(String app, String id);
        /** is this ask still waiting on cmd.ask.APP */
        boolean waiting(String app, String id);
        /** the answers on Core's own port: {id, from (the app Android named), body}; each is given once */
        List<Map<String, Object>> answers();
        /** waits until something may have changed, at most ms */
        void pause(long ms) throws InterruptedException;
    }
    /** starts and ends the engine page of an app that is closed (front/shell EngineService): the engines without the screen */
    public interface Host {
        /** is a page that open() started already there: true, and this ask counts as one that needs it, as after open() */
        boolean join(String app);
        /** has app's engine page started: null when it is starting or runs, else why it cannot, in words for the owner */
        String open(String app);
        /** did the page that open() started end by itself (the app stopped, or Android took its memory) */
        boolean lost(String app);
        /** no ask needs the page any more: it may end (each open() that gave null and each join() that gave true is followed by one done()) */
        void done(String app);
    }
    /** a part of Core that answers an ask by itself: the engine's output, or null when it cannot do it with this input (the
     *  app that has the engine gets it then) */
    public interface Local { Map<String, Object> answer(Map<String, Object> input, String app, BooleanSupplier stopped) throws Exception; }

    private final Line line; private final LongSupplier now; private final UnaryOperator<String> mask;
    private final Map<String, String> holders = new HashMap<>();
    private final Map<String, Local> locals = new ConcurrentHashMap<>();
    private volatile Host host;
    private final Doors doors = new Doors();
    /** the asks that are out: our id -> the app that has it; and the answers that came for them */
    private final Map<String, String> out = new ConcurrentHashMap<>();
    private final Map<String, String> came = new ConcurrentHashMap<>();
    private final java.util.concurrent.atomic.AtomicLong seq = new java.util.concurrent.atomic.AtomicLong();

    public AskDesk(Line line, LongSupplier now, UnaryOperator<String> mask) {
        this.line = line; this.now = now; this.mask = mask;
        for (String[] a : Ports.ASKS) holders.put(a[0], a[1]);
    }
    public void local(String ask, Local l) {
        if (!holders.containsKey(ask)) throw new IllegalArgumentException(ask + " is not in conf/ports.json asks");
        locals.put(ask, l);
    }

    public void host(Host h) { host = h; }

    /** the reply to one ask, as JSON; never throws. app: the sender as Android named it, null when it did not */
    public String answer(String app, String body, BooleanSupplier stopped) {
        String run = "";
        try {
            if (app == null || PortRules.pkgOf(app) == null) return reply(run, "refused", null, "Core could not confirm which app asks.");
            if (body == null || body.length() > MAX_CHARS) return reply(run, "refused", null, tooLarge("The question", body == null ? 0 : body.length()));
            Object o;
            try { o = Json.parse(body); } catch (RuntimeException e) { return reply(run, "refused", null, "The question could not be read."); }
            Map<String, Object> q = map(o);
            run = text(q.get("run"), 80);
            String ask = text(q.get("engine"), 32) + "." + text(q.get("ask"), 32), holder = holders.get(ask);
            if (holder == null) return reply(run, "refused", null, "No app answers " + ask + " for another app.");
            long end = now.getAsLong() + 1000L * Math.max(1, Math.min(MAX_S, q.get("seconds") instanceof Number ? ((Number) q.get("seconds")).longValue() : 60));
            Map<String, Object> input = map(masked(q.get("input")));
            String why = "";
            Local l = locals.get(ask);
            if (l != null) {
                try { Map<String, Object> r = l.answer(input, app, stopped); if (r != null) return stopped.getAsBoolean() ? stop(run) : bounded(reply(run, "done", map(masked(r)), "")); }
                catch (Exception e) { why = plain(e); }
            }
            if ("core".equals(holder)) return reply(run, "failed", null, why.isEmpty() ? "Core cannot do this with what it was given." : why);
            if (holder.equals(app)) return reply(run, "refused", null, name(holder) + " has this engine itself: close and open the app, then ask again.");
            int in = doors.enter(app, run, () -> now.getAsLong() >= end, stopped);
            if (in == Doors.STOPPED) return stop(run);
            if (in == Doors.FULL) return reply(run, "refused", null, "Core waits for " + AT_ONCE + " answers, and " + WAITING + " more asks stand in line. Ask again when one is done.");
            if (in == Doors.LATE) return reply(run, "failed", null, "Core was busy with other answers for as long as this one had. Ask again.");
            try { return handOver(app, holder, ask, run, input, end, stopped); } finally { if (in == Doors.IN) doors.leave(app, run); }
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); return stop(run); }
        catch (RuntimeException e) { return reply(run, "failed", null, plain(e)); }
    }

    /**
     * The doors of the desk and who minds them. An ask that finds all doors taken waits for its turn instead of being sent
     * away. The turns go by arrival, except that one app never holds more than SHARE doors while another app waits, so a busy
     * Coder does not shut Chat out. An ask made while answering another one (the same run) goes in with it: it would
     * otherwise wait for a door that only its own answer frees.
     */
    static final class Doors {
        static final int IN = 0, FULL = 1, LATE = 2, STOPPED = 3, GUEST = 4;
        private int busy;
        private final Map<String, Integer> apps = new HashMap<>();
        /** the runs that hold a door: run -> the app that came with it, once for each door */
        private final java.util.List<String[]> runs = new java.util.ArrayList<>();
        private final java.util.List<String[]> line = new java.util.ArrayList<>();

        synchronized int enter(String app, String run, BooleanSupplier late, BooleanSupplier stopped) throws InterruptedException {
            if (!run.isEmpty()) for (String[] h : runs) if (h[0].equals(run) && !h[1].equals(app)) return GUEST;
            if (line.size() >= WAITING && busy >= AT_ONCE) return FULL;
            String[] me = { app };
            line.add(me);
            try {
                while (next() != me) {
                    if (stopped.getAsBoolean()) return STOPPED;
                    if (late.getAsBoolean()) return LATE;
                    wait(LOOK_MS);
                }
                busy++; apps.merge(app, 1, Integer::sum);
                runs.add(new String[] { run, app });
                return IN;
            } finally { line.remove(me); notifyAll(); }
        }
        /** whose turn it is, or null when every door is taken */
        private String[] next() {
            if (busy >= AT_ONCE) return null;
            for (String[] w : line) if (apps.getOrDefault(w[0], 0) < SHARE || line.stream().allMatch(o -> o[0].equals(w[0]))) return w;
            return null;
        }
        synchronized void leave(String app, String run) {
            for (int i = 0; i < runs.size(); i++) if (runs.get(i)[0].equals(run) && runs.get(i)[1].equals(app)) { runs.remove(i); break; }
            busy--;
            if (apps.merge(app, -1, Integer::sum) <= 0) apps.remove(app);
            notifyAll();
        }
    }

    private String handOver(String app, String holder, String ask, String run, Map<String, Object> input, long end, BooleanSupplier stopped) throws InterruptedException {
        String id = "a" + Long.toString(now.getAsLong(), 36) + "-" + seq.incrementAndGet();
        Map<String, Object> q = new LinkedHashMap<>();
        int dot = ask.indexOf('.');
        q.put("engine", ask.substring(0, dot)); q.put("ask", ask.substring(dot + 1)); q.put("input", input); q.put("from", app); q.put("run", run);
        q.put("seconds", (double) Math.max(1, (end - now.getAsLong()) / 1000));
        String body = Json.json(q);
        if (body.length() > MAX_CHARS) return reply(run, "refused", null, tooLarge("The question", body.length()));
        out.put(id, holder);
        Host h = host; boolean opened = h != null && h.join(holder);   /* another ask had it started: it stays until this one is done too */
        try {
            /* one ask at a time waits to be taken: the page reads its port as a whole, and Android limits one answer to about 1 MB */
            synchronized (holder.intern()) {
                for (int n = 0; ; n++) {
                    String no = line.send(holder, message(PortRules.ASK, id, body));
                    if (no != null) return reply(run, "failed", null, "Core could not hand the question to " + name(holder) + ": " + no);
                    int t = taken(holder, id, Math.min(end, now.getAsLong() + TAKE_MS), stopped);
                    if (t == TAKEN) break;
                    if (t == STOPPED) return stop(run);
                    if (!opened) {
                        String cannot = h == null ? "" : h.open(holder); opened = cannot == null;
                        if (!opened) return reply(run, "refused", null, name(holder) + " does this, and it is not open. " + (cannot.isEmpty() ? "" : cannot + " ") + "Open " + name(holder) + ", then ask again.");
                    }
                    if (n == STARTS || h.lost(holder) || now.getAsLong() >= end) return reply(run, "refused", null, name(holder) + " does this, and its engines did not start in the background. Open " + name(holder) + ", then ask again.");
                }
            }
            while (true) {
                collect();
                String got = came.remove(id);
                if (got != null) return told(run, holder, got);
                if (opened && h.lost(holder)) return reply(run, "failed", null, name(holder) + " stopped while it worked on this. Nothing more comes from it: ask again.");
                boolean st = stopped.getAsBoolean();
                if (st || now.getAsLong() >= end) {
                    line.send(holder, message(PortRules.ASK_STOP, id, null));
                    return st ? stop(run) : reply(run, "failed", null, name(holder) + " did not finish in the time there was.");
                }
                line.pause(LOOK_MS);
            }
        } catch (InterruptedException e) {   /* Core itself stops waiting (its page closed): the other app stops too */
            line.send(holder, message(PortRules.ASK_STOP, id, null)); throw e;
        } finally { out.remove(id); came.remove(id); if (opened) h.done(holder); }
    }
    private static final int TAKEN = 0, STOPPED = 1, LEFT = 2;
    /** waits until the page takes the ask, or withdraws it: LEFT when nobody took it in time */
    private int taken(String holder, String id, long until, BooleanSupplier stopped) throws InterruptedException {
        while (line.waiting(holder, id)) {
            boolean st = stopped.getAsBoolean();
            if (!st && now.getAsLong() < until) { line.pause(LOOK_MS); continue; }
            if (line.withdraw(holder, id)) return st ? STOPPED : LEFT;
            break;   /* taken in this very moment: it runs, so it is waited for (or stopped by the caller) */
        }
        return TAKEN;
    }

    /** every answer on Core's port, to the ask it belongs to; one nobody waits for, or from another app, is dropped */
    private synchronized void collect() {
        for (Map<String, Object> a : line.answers()) {
            String id = String.valueOf(a.get("id")), who = out.get(id);
            if (who != null && who.equals(a.get("from")) && a.get("body") instanceof String) came.put(id, (String) a.get("body"));
        }
    }

    /** the engine's own reply, held to the one form and masked */
    private String told(String run, String holder, String body) {
        Map<String, Object> r;
        try { r = map(masked(Json.parse(body))); } catch (RuntimeException e) { return reply(run, "failed", null, name(holder) + "'s answer could not be read."); }
        Object st = r.get("state"); String state = "done".equals(st) || "stopped".equals(st) || "refused".equals(st) ? (String) st : "failed";
        String why = text(r.get("why"), 2000);
        if ("done".equals(state) && !(r.get("output") instanceof Map)) { state = "failed"; why = name(holder) + "'s answer had no result in it."; }
        return bounded(reply(run, state, "done".equals(state) ? map(r.get("output")) : null, why));
    }
    private String bounded(String reply) {
        if (reply.length() <= MAX_CHARS) return reply;
        Map<String, Object> r = map(Json.parse(reply));
        return reply(text(r.get("run"), 80), "failed", null, tooLarge("The answer", reply.length()));
    }

    static String reply(String run, String state, Map<String, Object> out, String why) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("run", run); r.put("state", state); r.put("verdict", out == null ? "" : text(out.get("verdict"), 80)); r.put("output", out);
        r.put("evidence", out == null ? null : out.get("evidence"));
        r.put("used", out != null && out.get("used") instanceof List ? out.get("used") : new ArrayList<>());
        r.put("why", why);
        return Json.json(r);
    }
    private static String stop(String run) { return reply(run, "stopped", null, "stopped"); }
    private static String tooLarge(String what, int n) {
        return what + " is too large to go between apps (" + (n + 999) / 1000 + " thousand characters, at most " + MAX_CHARS / 1000 + "). Send fewer or smaller files, or do it in the app that has the engine.";
    }
    private static String message(String kind, String id, String body) {
        Map<String, Object> m = new LinkedHashMap<>(); m.put("kind", kind); m.put("id", id); if (body != null) m.put("body", body);
        return Json.json(m);
    }
    /** an app's name as the owner knows it */
    static String name(String app) { return "core".equals(app) ? "Meridian Core" : "nullcloud".equals(app) ? "NullCloud" : app.isEmpty() ? "The app" : Character.toUpperCase(app.charAt(0)) + app.substring(1); }
    /** what went wrong, in the words its thrower chose; an exception without any says only that it did not work */
    private static String plain(Exception e) { String m = e.getMessage(); return m == null || m.trim().isEmpty() ? "Core could not do this now." : text(m, 300); }
    private static String text(Object o, int max) { String s = o == null ? "" : String.valueOf(o); return s.length() > max ? s.substring(0, max) : s; }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : new LinkedHashMap<>(); }
    /** a secret the asking page set aside: <SECRET-3>. The page puts the third one back in what comes home; the masker, which
     *  would read "Cookie: <SECRET-3>" as a cookie, sees only the text between the marks */
    private static final Pattern MARK = Pattern.compile("<SECRET-\\d{1,4}>");
    private String hide(String s) {
        Matcher m = MARK.matcher(s); StringBuilder b = null; int at = 0;
        while (m.find()) { if (b == null) b = new StringBuilder(); b.append(mask.apply(s.substring(at, m.start()))).append(m.group()); at = m.end(); }
        return b == null ? mask.apply(s) : b.append(mask.apply(s.substring(at))).toString();
    }
    /** every text in a JSON value through the masker */
    private Object masked(Object v) {
        if (v instanceof String) return hide((String) v);
        if (v instanceof Map) { Map<String, Object> m = new LinkedHashMap<>(); for (Map.Entry<?, ?> e : ((Map<?, ?>) v).entrySet()) m.put(String.valueOf(e.getKey()), masked(e.getValue())); return m; }
        if (v instanceof List) { List<Object> l = new ArrayList<>(); for (Object x : (List<?>) v) l.add(masked(x)); return l; }
        return v;
    }
}
