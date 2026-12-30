package com.meridian.core.work;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.util.Log;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import meridian.kernel.tasks.Tasks;

import meridian.bus.ports.PortRules;
import meridian.core.settings.Suite;
import meridian.core.work.AnswerLog;
import meridian.core.work.ModelFacts;
import meridian.core.work.PortStarts;
import meridian.core.work.PortUse;
import meridian.core.work.TermuxCancellation;
import meridian.core.work.TermuxStream;
import meridian.core.work.TermuxJobClass;
import meridian.core.work.WorkJob;
import meridian.core.work.StreamFold;
import meridian.core.work.WorkRecord;
import meridian.engine.memory.Fit;
import meridian.engine.residency.PortFit;
import meridian.engine.residency.Turbo;
import meridian.engine.residency.Wake;
import meridian.engine.router.Choice;
import meridian.engine.router.Router;
import meridian.engine.router.Table;

/**
 * Meridian Core runs the family's long work, so closing an app never kills it. An app that is on screen starts this service
 * (startForegroundService, action com.meridian.core.WORK; only apps with the family key: permission com.meridian.permission.CORE).
 * Progress and results go to the app's tlm.work port, one entry per job id (WorkRecord), so the app sees them at once when
 * open (change notice) or when opened again.
 *
 * Kinds (extra "kind"):
 *   http    POST "body" to "url" (local model servers and https), "headers" JSON; "stream": text grows while it streams; an
 *           empty "body" is a GET. With "job" instead of a url, the router (engine/router) picks the server, holds another
 *           app's job while Chat's server is busy (Allow / Deny on the phone), starts a server that is down (the wake:
 *           engine/residency, its Fit from the port's own preset, PortFit) and moves a chain job on when a server fails.
 *   shell   "cmd" through Core's helper (phone/elevation)
 *   termux  "script" in Termux; optional "jobKind" (build | download | index | upkeep | light); with "stream" the output comes to Core while it runs (TermuxStream) and cancel stops it
 *   wake    start one server ("job": a port or a job name); "on": its preset was changed, so a server that runs something
 *           else is replaced. The record's route has the port and, when it did not start, why in one sentence
 *   ports   every model port: what runs there, its state, context, vision, speed (CorePorts.state); starts nothing
 *   sleep   stop one idle server ("job": a port) the owner lets sleep (PortStarts.mayStop)
 *   ask     one engine's ask for another app's engine ("body"; bus/ports AskDesk): its reply is the job's text
 *   phone   the phone readings lease (PhoneReader)       lease   an app's task lease (Leases)
 *   watch   Gaming's game profiles (GameWatch)           cancel  stops job "id"
 * The service runs in the foreground (one notification) while anything runs, and stops itself when nothing is left.
 * The old Core WorkService, its parts now in their own classes and stations.
 */
public class WorkService extends Service {
    public static final String ACTION = "com.meridian.core.WORK";

    /** Core-owned long-lived reader lease; callers renew it while their service needs current phone telemetry. */
    public static void phoneLease(Context context, String owner, boolean on) {
        PhoneReader.lease(context, owner, on, null);
    }
    private static final int NOTE = 7410;
    /** Core's job threads (kernel/tasks): one per running job. 16 at once = the eight model ports (8080-8087), each
     *  streaming one answer, plus up to eight Termux jobs (TermuxJobs allows 1 to 8 slots; Android stops child processes
     *  past 32 for all apps together). 32 more wait in line; past that a job ends at once with the reason. Its use is
     *  counted (Tasks.stats, in Survival's report) so the numbers can be set from what the phone shows. */
    static final int JOB_THREADS = 16, JOB_LINE = 32;
    private Tasks.Pool pool;
    /** the newest start: the service stops only if no start came after the one that ended the last job */
    private volatile int lastStart;
    private static final Map<String, HttpURLConnection> LIVE = new ConcurrentHashMap<>();
    static final Map<String, String> RUNNING = new ConcurrentHashMap<>();   // app:id -> label
    private static volatile WorkService self;
    private GameWatch watch;

    /** What other parts of Core add to the work, registered by Core's Application (none: nothing happens). */
    public interface Hooks {
        /** the pulse of a routed model job (care/pulse) */
        void beat(Context c, String id, boolean ok, long ms, String note, String err);
        /** a Termux job's answer came back (TermuxDone): the parts that started it read it */
        void termuxDone(Context c, String app, String id, boolean ok, String out);
        /** a model on this phone did not answer: a paired Core may (peer/mesh); null when there is none, else {state, code, text, error} */
        JSONObject peer(Context c, String body, String headers, String url, java.util.function.BooleanSupplier cancelled) throws Exception;
    }
    private static volatile Hooks hooks;
    public static void hooks(Hooks h) { hooks = h; }

    @Override public IBinder onBind(Intent i) { return null; }
    @Override public void onCreate() {
        super.onCreate();
        self = this;
        watch = new GameWatch(this);
        pool = Tasks.pool("core.work", JOB_THREADS, JOB_LINE);
        /* Recover the durable profile owner before any new Watch request can apply another profile. */
        if (watch.recover()) foreground("Restoring game settings");
    }

    /** Keep Android's sticky restart contract only while the watcher/recovery worker owns this service. */
    private int continuation() { return watch != null && watch.running() ? START_STICKY : START_NOT_STICKY; }
    /** Android ends the service: every job still waiting in line or still running ends now, with an error its page
     *  sees (WorkJob.leftovers), so no page waits for an answer that never comes */
    @Override public void onDestroy() {
        /* A live watch owns a foreground service until its durable owner snapshot is restored.
           Do not enqueue an asynchronous restore from onDestroy and then immediately tear the service down. */
        for (String a : Leases.TASKS.keySet()) Leases.drop(this, a);
        self = null;
        for (String[] j : WorkJob.leftovers(pool.stop(), new java.util.HashSet<>(RUNNING.keySet()))) {
            String key = WorkJob.key(j[0], j[1]);
            RUNNING.remove(key);
            TermuxCancellation.finish(key);
            releaseTermuxLease(this, key);
            put(this, j[0], j[1], "error", "termux", "", 0, "Core stopped before this job ended. Start it again.", 0);
        }
        super.onDestroy();
    }

    @Override
    public synchronized int onStartCommand(Intent in, int flags, int startId) {
        lastStart = startId;
        foreground(watch != null && watch.restoring() ? "Restoring game settings" : "Meridian Core is working");
        if (in == null || !ACTION.equals(in.getAction())) { done(); return continuation(); }
        String kind = str(in, "kind"), app = clean(str(in, "app")), id = clean(str(in, "id"));
        /* the sender is the package Android recorded on the "who" PendingIntent, not the "app" extra it wrote itself. A family
           app that names another app is corrected to itself; one Core cannot confirm is never treated as Chat. */
        String real = sender(in);
        boolean verified = real != null && real.equals(app);
        if (real != null && !real.equals(app)) { Log.w("MeridianWork", "app \"" + app + "\" corrected to \"" + real + "\""); app = real; verified = true; }
        if ("watch".equals(kind)) { watch.set(in.getBooleanExtra("on", false)); done(); return continuation(); }
        if ("cancel".equals(kind)) { cancel(app, id); done(); return continuation(); }
        if ("phone".equals(kind)) { PhoneReader.lease(this, app, in.getBooleanExtra("on", true), this::doneLater); done(); return continuation(); }
        if ("lease".equals(kind)) { Leases.lease(this, app, in.getBooleanExtra("on", false), str(in, "why"), this::doneLater); done(); return continuation(); }
        if (app.length() == 0 || id.length() == 0) { done(); return continuation(); }
        if ("http".equals(kind)) http(app, verified, id, str(in, "url"), str(in, "job"), str(in, "path"), str(in, "body"), str(in, "headers"), in.getBooleanExtra("stream", false), in.getBooleanExtra("fold", false), num(in, "pick"));
        else if ("shell".equals(kind)) shell(app, id, str(in, "cmd"));
        else if ("termux".equals(kind)) { TermuxJobClass.Kind jobKind = TermuxJobClass.fromExtra(str(in, TermuxJobClass.EXTRA)); if (in.getBooleanExtra("stream", false)) termuxStream(app, id, str(in, "script"), jobKind); else termux(app, id, str(in, "script"), jobKind); }
        else if ("wake".equals(kind)) wake(app, id, str(in, "job"), in.getBooleanExtra("on", false));
        else if ("ports".equals(kind)) ports(app, id);
        else if ("sleep".equals(kind)) sleep(app, id, num(in, "job"));
        else if ("route".equals(kind)) route(app, verified, id, str(in, "job"), num(in, "pick"), "1".equals(str(in, "image")), num(in, "chars"), str(in, "text"));
        else if ("ask".equals(kind)) ask(verified ? app : null, app, id, str(in, "body"));
        else if ("turbo".equals(kind)) turbo(app, id, str(in, "job"), in.getBooleanExtra("on", false));
        done();
        return continuation();
    }

    private static String str(Intent i, String k) { String v = i.getStringExtra(k); return v == null ? "" : v; }
    private static int num(Intent i, String k) { String v = str(i, k); return v.matches("\\d{1,9}") ? Integer.parseInt(v) : 0; }
    /** The family app that made the intent's "who" PendingIntent (Android's record of the creator), or null. */
    @SuppressWarnings("deprecation")
    private static String sender(Intent in) {
        try {
            Object o = in.getParcelableExtra("who");
            if (!(o instanceof PendingIntent)) return null;
            return PortRules.appOf(((PendingIntent) o).getCreatorPackage());
        } catch (Throwable t) { return null; }
    }
    private static String clean(String s) { String c = s.replaceAll("[^A-Za-z0-9_.:-]", ""); return c.substring(0, Math.min(64, c.length())); }
    private static String label(String app) { return app.length() == 0 ? "Family" : Character.toUpperCase(app.charAt(0)) + app.substring(1); }

    /* ---------------------------------------------------------------- results on the tlm.work port */
    static void put(Context c, String app, String id, String state, String kind, String text, int code, String err, long ms) {
        put(c, app, id, state, kind, text, code, err, ms, null, null);
    }
    static void put(Context c, String app, String id, String state, String kind, String text, int code, String err, long ms, Map<String, Object> gate, Map<String, Object> route) {
        try {
            long at = System.currentTimeMillis();
            android.os.Bundle r = FamilyDataProvider.publish(c, "tlm.work." + app, id, WorkRecord.json(state, kind, text, code, err, ms, at, gate, route));
            if (r.getString("err") != null) FamilyDataProvider.publish(c, "tlm.work." + app, id, WorkRecord.refused(kind, code, ms, at, r.getString("err")));
        } catch (Throwable ignored) { }
    }

    /** a window in Termux that shows the owner what goes on there; while he works in Termux himself, his own window stays in front */
    public static String termuxWindow(Context c, String name, String script) {
        return TermuxRunner.window(c.getApplicationContext(), name, script, !"com.termux".equals(Front.app(c)));
    }

    /** what Core keeps this app at work for, "" when nothing: a long task it asked for, a job of its own, or its engines for another app */
    public static String worksFor(String app) {
        Object[] t = Leases.TASKS.get(app); if (t != null) return String.valueOf(t[1]).isEmpty() ? "A long task goes on" : String.valueOf(t[1]);
        for (Map.Entry<String, String> e : RUNNING.entrySet()) if (e.getKey().startsWith(app + ":")) return e.getValue();
        return EngineHost.busy(app) ? "Its engines work for another app" : "";
    }

    private void begin(String app, String id, String what) { RUNNING.put(app + ":" + id, what); TermuxCancellation.begin(app + ":" + id); foreground(what); }
    private void end(String app, String id) { String key = app + ":" + id; RUNNING.remove(key); PORT_USE.release(key); TermuxCancellation.finish(key); done(); }
    static boolean cancellationRequested(String key) { return TermuxCancellation.requested(key); }
    private void doneLater() { done(); }

    /** Called by GameWatch only after its restore has completed and its worker has exited. */
    void watchFinished() { done(); }

    /** stays in the foreground while work runs; stops when none is left */
    private synchronized void done() {
        if (self != this) return;   /* ended already (onDestroy answered what was left) */
        if (!RUNNING.isEmpty() || watch.running() || PhoneReader.on() || !Leases.TASKS.isEmpty()) {
            foreground(!Leases.TASKS.isEmpty() ? Leases.text() : RUNNING.isEmpty() ? (watch.restoring() ? "Restoring game settings" : watch.running() ? "Watching game profiles" : "Reading the phone") : RUNNING.values().iterator().next());
            return;
        }
        /* stopSelfResult: a start that came in meanwhile (its job not begun yet) keeps the service, and its job */
        if (stopSelfResult(lastStart)) { try { stopForeground(Service.STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) { } }
    }

    private int icon() { int i = getResources().getIdentifier("ic_stat_meridian", "drawable", getPackageName()); return i != 0 ? i : getApplicationInfo().icon; }

    private void foreground(String text) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel("core_work", "Meridian Core work", NotificationManager.IMPORTANCE_LOW));
            Notification n = new Notification.Builder(this, "core_work").setSmallIcon(icon())
                .setContentTitle("Meridian Core").setContentText(text).setOngoing(true).setOnlyAlertOnce(true).build();
            startForeground(NOTE, n);
        } catch (Throwable t) {
            /* e.g. ForegroundServiceStartNotAllowedException (API 31+) when the caller was not on screen; visible in logcat */
            Log.w("MeridianWork", "startForeground failed: " + t);
        }
    }

    /* ---------------------------------------------------------------- the model servers' state for the router */
    static final PortUse PORT_USE = new PortUse();   // app:id -> loopback port it streams from now (synchronized with CorePorts.stopIfIdle)
    /** Chat's model ports stopped while a game is in front (GameWatch): every job to them waits */
    static final Set<Integer> PAUSED = Collections.newSetFromMap(new ConcurrentHashMap<Integer, Boolean>());

    /** llama-server's state for the router: a paused model or one another Core job streams from counts as busy */
    static final Router.Probe PROBE = new Router.Probe() {
        public Router.Health look(int port) {
            if (PAUSED.contains(port)) return Router.Health.BUSY;
            String base = "http://127.0.0.1:" + port;
            String[] h = quickGet(base + "/health");
            int hc = Integer.parseInt(h[0]);
            if (hc == 0) return Router.Health.DOWN;
            String[] sl = quickGet(base + "/slots");
            Router.Health r = Router.health(hc, h[1], Integer.parseInt(sl[0]), sl[1]);
            if (r == Router.Health.UP && PORT_USE.isInUse(port)) return Router.Health.BUSY;
            return r;
        }
    };

    /** GET with short timeouts: {code, body}; code "0" when nothing answered */
    static String[] quickGet(String url) { return quickGet(url, 65536); }
    /** max: how much is read. /props carries the model's whole chat template, and cut in the middle it is no JSON at all */
    static String[] quickGet(String url, int max) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(400); c.setReadTimeout(800);
            int code = c.getResponseCode();
            InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
            StringBuilder sb = new StringBuilder();
            if (is != null) { Reader rd = new InputStreamReader(is, "UTF-8"); char[] b = new char[4096]; int n; while ((n = rd.read(b)) > 0 && sb.length() < max) sb.append(b, 0, n); rd.close(); }
            return new String[] { String.valueOf(code), sb.toString() };
        } catch (Throwable t) { return new String[] { "0", "" }; }
        finally { if (c != null) try { c.disconnect(); } catch (Throwable ignored) { } }
    }

    /* ---------------------------------------------------------------- which running model gets a job (engine/router Choice) */
    /** the speeds measured on this phone, handed in by Core's Application (engine/proven-settings); null: speed decides nothing */
    public static volatile ModelFacts.Speed SPEED;
    private static final java.util.Random RND = new java.util.Random();

    /** what runs on a port, by its own word */
    static Choice.Seat seat(int port) { return ModelFacts.seat(port, quickGet("http://127.0.0.1:" + port + "/props", 1 << 20)[1]); }

    /** the one decision for every app's job: pick is the port decided before (0: none), honoured only when it is one of the
     *  job's own ports. It chooses among what runs and starts nothing. */
    private Router.Route decide(String job, String app, boolean verified, int pick, boolean image, double tokens, int need, long now, meridian.engine.router.Breaker breaker) {
        Choice.Record rec = null;
        try { rec = ModelFacts.record(com.meridian.core.mind.MindApi.mind(this), RND, SPEED); }
        catch (Throwable t) { Log.w("MeridianWork", "the model record was not read; the table's order stands", t); }
        return Topology.router(this).resolve(job, app, verified, PROBE, breaker, now, new Choice(pick, image, tokens, WorkService::seat, rec).weighed(need));
    }
    /** how hard the message is, for the router; what cannot be weighed goes by the table's order */
    private static int weigh(Table.Job j, String of, boolean text) {
        if (j == null) return 0;
        try { return text ? ModelFacts.needOf(j.measure, of) : ModelFacts.need(j.measure, of); } catch (Throwable t) { Log.w("MeridianWork", "the message was not weighed; the table's order stands", t); return 0; }
    }
    /** the routing record of a job that goes to port */
    private Map<String, Object> routed(String job, int port, String why, List<String> tried, int[] order) {
        Table.Job j = Topology.router(this).table.job(job);
        return WorkRecord.route(job, port, why, tried, Choice.name(seat(port).model), j == null ? job : j.measure, order);
    }

    /** a first answer that took longer than this is not asked for again: the apps wait 90 seconds for a talk job (voice/aurora) */
    private static final long STEP_UP_MS = 40000;
    /** the answer a stronger model was asked to better; it comes back when that one fails */
    private static final class First {
        final String text; final int code, port; final Map<String, Object> route;
        First(String text, int code, int port, Map<String, Object> route) { this.text = text; this.code = code; this.port = port; this.route = route; }
    }
    private String engine() { return FamilyDataProvider.portData(this, "prm.engine", null); }

    /* ---------------------------------------------------------------- http (model answers, NullCloud streams) */
    /**
     * job empty: url is the address (a page, an https service, or an app's call to its own server).
     * job set: a model request; path is the server path ("/v1/chat/completions") and the router picks the server. A chain job
     * moves to the next server when the chosen one fails before answering; a job with no server left ends "error" with
     * err "no-model: why" and its route, so the caller can go on without a model.
     */
    private void http(final String app, final boolean verified, final String id, final String url0, final String job, final String path, final String body, final String headers, final boolean stream, final boolean fold, final int pick) {
        final Router router = Topology.router(this);
        final boolean routed = job.length() > 0;
        if (routed && !Router.safePath(path)) { put(this, app, id, "error", "http", "", 0, "Core refused the path of this model request.", 0); return; }
        if (!routed && !Router.allowedUrl(url0)) { put(this, app, id, "error", "http", "", 0, "Only a model on this phone or an https address.", 0); return; }
        /* a model server is reached by a job; only the app that owns it may name its address */
        final int direct = routed ? 0 : Router.loopbackPort(url0);
        final meridian.engine.router.Table.Server srv = direct > 0 ? router.table.server(direct) : null;
        final String owner = srv == null ? null : srv.owner;
        if (owner != null && !(verified && owner.equals(app))) {
            put(this, app, id, "error", "http", "", 0, "A model request names a job, not a port: Core picks the server (engine/router).", 0);
            return;
        }
        begin(app, id, label(app) + " answer");
        put(this, app, id, "running", "http", "", 0, "", 0);
        go(app, id, new Runnable() { public void run() {
            if ((routed || direct > 0) && !cooled(app, id, "http", "models")) return;
            long t0 = System.currentTimeMillis();
            String url = url0; int port = direct; Map<String, Object> route = null;
            List<String> tried = new ArrayList<>();
            boolean hold; int[] order = null; int need = 0; double tokens = 0; First first = null;
            if (routed) {
                final boolean image = ModelFacts.image(body); tokens = ModelFacts.tokens(body);
                need = weigh(router.table.job(job), body, false);
                Router.Route r = decide(job, app, verified, pick, image, tokens, need, t0, Topology.BREAKER);
                tried.addAll(r.tried);
                /* no server for the job: Core starts the first one of its order that may be started and waits for it (not when
                   one runs and cannot do it: a choice never loads a model) */
                if (r.mayWake()) {
                    String eng = engine();
                    int w = Topology.residency(WorkService.this).target(job, PROBE, eng);
                    if (w > 0) {
                        put(WorkService.this, app, id, "running", "http", "", 0, "", System.currentTimeMillis() - t0, null, WorkRecord.route(job, w, "starting the " + router.role(w) + " on " + w, tried));
                        if (wakeWait(app, id, w, eng, tried)) { Topology.BREAKER.ok(w); r = decide(job, app, verified, pick, image, tokens, need, System.currentTimeMillis(), Topology.BREAKER); tried.addAll(r.tried); }
                    }
                }
                if (r.none()) {
                    put(WorkService.this, app, id, "error", "http", "", 0, "no-model: " + r.why, 0, null, WorkRecord.route(job, 0, r.why, tried));
                    end(app, id);
                    return;
                }
                port = r.port; order = r.order; url = "http://127.0.0.1:" + port + path; hold = r.hold;
                if (!hold && port > 0 && !PAUSED.contains(port)) PORT_USE.acquire(app + ":" + id, port);
                route = routed(job, port, r.why, tried, order);
                put(WorkService.this, app, id, "running", "http", "", 0, "", 0, null, route);
            } else {
                /* a paused model holds every job, Chat's own too: it cannot answer until it continues */
                hold = direct > 0 && (PAUSED.contains(direct) || router.heldPort(verified ? app : "", url, router.chatPorts(engine())) > 0);
            }
            if (port > 0 && PAUSED.contains(port)) hold = true;
            if (hold) {
                PORT_USE.release(app + ":" + id);
                GATES.put(app + ":" + id, new Gate(port));
                String why = hold(app, id, port);
                if (why != null) {
                    boolean stopped = why.length() == 0;
                    put(WorkService.this, app, id, stopped ? "cancelled" : "error", "http", "", 0, stopped ? "" : why, 0, null, route);
                    end(app, id);
                    return;
                }
            }
            /* the owner's internet switches (core/settings, published on prm.suite): loopback always, the internet only when on */
            if (!Suite.netAllowed(Suite.read(FamilyDataProvider.portData(WorkService.this, "prm.suite", null)), url)) {
                PORT_USE.release(app + ":" + id);
                put(WorkService.this, app, id, "error", "http", "", 0, "Offline: the internet is switched off in Meridian Core", 0);
                end(app, id);
                return;
            }
            final String jobKey = app + ":" + id;
            /* "fold": the words show while they come, and the job still ends with the one whole answer (StreamFold) */
            final String folded = fold && !stream && body != null && !body.isEmpty() ? StreamFold.asked(body) : null;
            StringBuilder sb = new StringBuilder();
            int code = 0; String err = ""; boolean woke = false;
            while (true) {
                HttpURLConnection c = null;
                sb.setLength(0); code = 0; err = "";
                try {
                    int lp = Router.loopbackPort(url);
                    if (lp > 0) PORT_USE.acquire(jobKey, lp);
                    c = (HttpURLConnection) new URL(url).openConnection();
                    LIVE.put(jobKey, c);
                    if (cancellationRequested(jobKey)) { LIVE.remove(jobKey); break; }   /* stopped while it waited, before there was a connection to close */
                    c.setConnectTimeout(8000); c.setReadTimeout(900000);
                    final boolean get = body == null || body.isEmpty();   /* no body = GET (e.g. llama-server /lora-adapters) */
                    if (get) c.setRequestMethod("GET");
                    else { c.setRequestMethod("POST"); c.setDoOutput(true); }
                    c.setRequestProperty("Content-Type", "application/json");
                    if (stream || folded != null) c.setRequestProperty("Accept", "text/event-stream");
                    if (headers.length() > 0) {
                        JSONObject h = new JSONObject(headers);
                        for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); c.setRequestProperty(k, h.optString(k)); }
                    }
                    if (!get) { OutputStream os = c.getOutputStream(); String send = folded != null ? folded : body; int to = port > 0 ? port : direct;
                        if (to > 0 && send.contains("\"messages\"")) try { send = ModelFacts.suited(send, seat(to).model); } catch (Exception e) { Log.w("MeridianWork", "the model did not say its name", e); }
                        os.write(send.getBytes("UTF-8")); os.close(); }
                    code = c.getResponseCode();
                    InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (is != null) {
                        Reader rd = new InputStreamReader(is, "UTF-8");
                        char[] buf = new char[8192]; int n; long last = 0;
                        StreamFold words = folded != null && code < 400 ? new StreamFold() : null;
                        boolean fresh = false;
                        while ((n = rd.read(buf)) > 0) {
                            if (words != null) {
                                fresh |= words.feed(buf, n);
                                long now = System.currentTimeMillis();
                                if (fresh && now - last > 200) { last = now; fresh = false; put(WorkService.this, app, id, "running", "http", words.words(), code, "", now - t0, null, route); }
                                continue;
                            }
                            if (WorkRecord.append(sb, buf, n)) { err = WorkRecord.TRUNCATED; break; }
                            long now = System.currentTimeMillis();
                            if (stream && now - last > 250) { last = now; put(WorkService.this, app, id, "running", "http", sb.toString(), code, "", now - t0, null, route); }
                        }
                        rd.close();
                        if (words != null) {
                            boolean whole = words.ended();
                            if (words.error().length() > 0) { code = 500; sb.append(words.error()); }
                            else if (!whole) err = "the model server ended in the middle of its answer";
                            else sb.append(words.whole());
                        }
                    }
                } catch (Throwable t) { err = t.getClass().getSimpleName() + ": " + t.getMessage(); }
                finally { if (c != null) try { c.disconnect(); } catch (Throwable ignored) { } PORT_USE.release(jobKey); }
                if (!routed && direct > 0 && owner != null && (code == 0 || Wake.loading(code, sb)) && !woke && LIVE.containsKey(jobKey) && Router.failover(code, err, "") && url.contains("/completion")) {
                    /* an app's own server slept (its idle minutes): Core starts it and asks once more */
                    woke = true;
                    String eng = engine();
                    /* somebody else may be starting it already: then it answers "Loading model", and this job waits for the same start
                       (4.2.5 on the S26 gave the owner that sentence as the answer, eight seconds before the model was ready) */
                    Router.Health at = PROBE.look(direct);
                    if (at == Router.Health.UP) continue;
                    if (Topology.residency(WorkService.this).wakeable(direct, eng) && (at == Router.Health.DOWN || at == Router.Health.LOADING) && wakeWait(app, id, direct, eng, tried, at == Router.Health.DOWN)) continue;
                }
                if (!routed || !LIVE.containsKey(jobKey)) break;
                if (!router.table.job(job).chain()) break;   /* a seat has no next server: its answer, or its error, is the result */
                if (!Router.failover(code, err, sb.toString()) || (stream && code > 0 && code < 400 && sb.length() > 0)) {
                    if (code > 0 && code < 500) Topology.BREAKER.ok(port);
                    /* a talk or reading job whose answer is none ("I don't know", empty, a loop): the next bigger model that runs already
                       answers once instead. Nothing is started for it. Not after a slow first answer: the asker waits for both together */
                    if (first != null || stream || code != 200 || err.length() > 0 || System.currentTimeMillis() - t0 > STEP_UP_MS) break;
                    String none; int up;
                    try {
                        none = ModelFacts.weak(router.table.job(job).measure, need, body, sb.toString());
                        up = none.isEmpty() ? 0 : router.bigger(job, order, port, WorkService::seat, tokens, PROBE, Topology.BREAKER, System.currentTimeMillis());
                    } catch (Throwable t) { Log.w("MeridianWork", "the answer was not judged; it stands", t); break; }
                    if (up == 0 || PAUSED.contains(up)) break;
                    String who = Choice.name(seat(port).model);
                    first = new First(sb.toString(), code, port, route);
                    tried.add(port + " " + none);
                    port = up; url = "http://127.0.0.1:" + port + path;
                    route = routed(job, port, who + " " + none + ", so " + Choice.name(seat(port).model) + " answered", tried, order);
                    put(WorkService.this, app, id, "running", "http", "", 0, "", System.currentTimeMillis() - t0, null, route);
                    continue;
                }
                /* the server failed before it answered: it is skipped for a while (a too-small context is not its fault) */
                boolean contextOnly = code == 400;
                if (!contextOnly) Topology.BREAKER.fail(port, System.currentTimeMillis());
                if (first != null) break;   /* the stronger one failed: the first answer stands */
                tried.add(port + (contextOnly ? " context too small" : " failed: " + (code > 0 ? "HTTP " + code : err)));
                int next = router.after(job, order, port, PROBE, Topology.BREAKER, System.currentTimeMillis(), tried);
                if (next == 0) {
                    String why = "no model could answer \"" + job + "\": going on without one";
                    route = WorkRecord.route(job, 0, why, tried);
                    if (code == 0 || code >= 500) { err = "no-model: " + why; code = 0; sb.setLength(0); }
                    break;
                }
                port = next; url = "http://127.0.0.1:" + port + path;
                route = routed(job, port, "", tried, order);
                put(WorkService.this, app, id, "running", "http", "", 0, "", System.currentTimeMillis() - t0, null, route);
            }
            boolean wasCancelled = !LIVE.containsKey(jobKey);
            if (first != null && !wasCancelled && (code != 200 || err.length() > 0)) { sb.setLength(0); sb.append(first.text); code = first.code; err = ""; port = first.port; route = first.route; }
            Hooks hk = hooks;
            if (!wasCancelled && !routed && !stream && code == 0 && err.length() > 0 && hk != null) {
                put(WorkService.this, app, id, "running", "http", "Local model unreachable; trying paired Core…", 0, "", System.currentTimeMillis() - t0);
                try {
                    JSONObject remote = hk.peer(WorkService.this, body, headers, url, () -> !LIVE.containsKey(jobKey));
                    if (remote != null) {
                        code = remote.optInt("code", 0);
                        sb.setLength(0); sb.append(remote.optString("text", ""));
                        String state = remote.optString("state", "error");
                        err = "done".equals(state) || "cancelled".equals(state) ? "" : remote.optString("error", "Remote model task " + state);
                    }
                } catch (Throwable remoteError) {
                    err = "Local model failed (" + err + "); peer fallback failed: " + remoteError.getClass().getSimpleName() + ": " + remoteError.getMessage();
                }
            }
            if (wasCancelled && routed && port > 0) Topology.BREAKER.release(port);
            boolean cancelled = LIVE.remove(jobKey) == null;
            /* the pulse: a model job the router routed, and how it ended (a cancelled one says nothing) */
            if (routed && !cancelled && hk != null) {
                boolean good = err.length() == 0 && code > 0 && code < 400;
                hk.beat(WorkService.this, "core.modelgate", good, System.currentTimeMillis() - t0, "\"" + job + "\" " + (port > 0 ? "on " + port : "without a model"), good ? null : (err.length() > 0 ? err : "HTTP " + code));
            }
            put(WorkService.this, app, id, cancelled ? "cancelled" : err.length() > 0 || code >= 400 ? "error" : "done", "http", sb.toString(), code, err, System.currentTimeMillis() - t0, null, route);
            if (!cancelled && code == 200 && err.isEmpty() && url.contains("/completion")) ranAt(app, Router.loopbackPort(url), sb.toString());
            end(app, id);
        } });
    }

    /** what this answer ran at, for every app's picture of the models (tlm.answers) */
    private void ranAt(String app, int port, String answer) {
        if (port <= 0 || answer.indexOf("\"timings\"") < 0) return;
        try {
            synchronized (AnswerLog.class) {
                String now = AnswerLog.add(FamilyDataProvider.portData(this, "tlm.answers", null), answer, port, Choice.name(seat(port).model), app, System.currentTimeMillis());
                if (now != null) FamilyDataProvider.publish(this, "tlm.answers", now);
            }
        } catch (Throwable t) { Log.w("MeridianWork", "the answer's speed was not kept", t); }
    }

    private void cancel(String app, String id) {
        String key = app + ":" + id;
        TermuxCancellation.cancel(key);
        Gate g = GATES.get(key);
        if (g != null) { g.cancelled = true; synchronized (g) { g.notifyAll(); } }
        HttpURLConnection c = LIVE.remove(key);
        /* this is the main thread, where Android allows no network: closing a connection and telling Termux are. A thread of its
           own, not the pool: a stop must not wait behind the jobs it stops */
        final Context app0 = getApplicationContext();
        new Thread(() -> {
            if (c != null) try { c.disconnect(); } catch (RuntimeException e) { Log.w("MeridianWork", "the connection was gone already", e); }
            TermuxRunner.cancel(app0, key);
        }, "core.cancel").start();
        releaseTermuxLease(this, key);
    }

    /* ---------------------------------------------------------------- Chat's model servers, shared */
    /** a held job: its port and the owner's answer */
    static final class Gate {
        final int port; volatile boolean allowed, denied, cancelled, asked;
        Gate(int port) { this.port = port; }
    }
    static final Map<String, Gate> GATES = new ConcurrentHashMap<>();   // app:id -> held job
    void wakeGates() { for (Gate g : GATES.values()) synchronized (g) { g.notifyAll(); } }

    /** Holds the job until its server is free or the owner allows it. null: go; "": stopped (cancel); else why not. */
    private String hold(String app, String id, int port) {
        String key = app + ":" + id;
        Gate g = GATES.get(key);
        if (g == null) return null;
        Router router = Topology.router(this);
        long t0 = System.currentTimeMillis();
        try {
            while (true) {
                boolean paused = PAUSED.contains(port);
                boolean busy = paused || serverBusy(port) || portInUse(port, key);
                Router.Step step = Router.next(busy, paused, g.allowed, g.denied, g.cancelled, System.currentTimeMillis() - t0);
                if (step == Router.Step.GO) { if (g.asked) gateState(app, id, port, g.allowed ? "allowed" : "free"); return null; }
                if (step == Router.Step.CANCELLED) return "";
                if (step == Router.Step.DENIED) { gateState(app, id, port, "denied"); return "Not allowed: Chat's " + router.role(port) + " on " + port + " stays with Chat."; }
                if (step == Router.Step.TIMEOUT) return "Chat's " + router.role(port) + " on " + port + " stayed busy for 10 minutes. Try again later, or use the app's own model.";
                if (!g.asked) { g.asked = true; gateState(app, id, port, paused ? "paused" : "waiting"); ask(app, id, port); }
                synchronized (g) { try { g.wait(Router.POLL_MS); } catch (InterruptedException e) { return ""; } }
            }
        } finally { GATES.remove(key); unask(app, id); }
    }

    /** the owner's answer from the question on the phone (GateAction) */
    private void gateAnswer(String app, String id, boolean allow) {
        Gate g = GATES.get(app + ":" + id);
        if (g == null) return;
        if (allow) g.allowed = true; else g.denied = true;
        /* Allow on a paused model is "resume now": the models continue and keep their own cores again */
        if (allow && PAUSED.contains(g.port)) watch.resumeModels();
        synchronized (g) { g.notifyAll(); }
    }
    /** GateAction's way in (Core's own notification only: not a WorkService kind, so no app can allow its own job) */
    static void answer(String app, String id, boolean allow) { WorkService s = self; if (s != null) s.gateAnswer(app, id, allow); }

    private boolean portInUse(int port, String me) {
        return PORT_USE.isInUseByOther(port, me);
    }

    /** llama-server's own view: /slots (is_processing), else /health 503 */
    private static boolean serverBusy(int port) {
        String base = "http://127.0.0.1:" + port;
        String[] s = quickGet(base + "/slots");
        int sc = Integer.parseInt(s[0]);
        if (sc == 200) return Router.busy(sc, s[1], 0);
        return Router.busy(sc, s[1], Integer.parseInt(quickGet(base + "/health")[0]));
    }

    private void gateState(String app, String id, int port, String st) {
        put(this, app, id, "running", "http", "", 0, "", 0, WorkRecord.gate(port, st, Topology.router(this).role(port)), null);
    }

    private static int gateNote(String app, String id) { return 7500 + ((app + ":" + id).hashCode() & 0x3ff); }

    /** the question on the phone: Allow (send now, beside Chat's work) or Deny */
    private void ask(String who, String id, int port) {
        try {
            String role = Topology.router(this).role(port);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel("core_gate", "Meridian Core: shared model", NotificationManager.IMPORTANCE_HIGH));
            boolean paused = PAUSED.contains(port);
            String game = watch.game();
            String text = paused
                ? "Chat's " + role + " is paused while you play" + (game.length() > 0 ? " (" + game + ")" : "") + ". " + label(who) + "'s request goes as soon as the game closes, or now if you resume the models."
                : label(who) + " wants Chat's " + role + " (" + port + "). Chat is using it now. It goes on its own when the model is free.";
            Notification n = new Notification.Builder(this, "core_gate").setSmallIcon(icon())
                .setContentTitle(label(who) + " is waiting for the model").setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setOnlyAlertOnce(true).setAutoCancel(true)
                .addAction(new Notification.Action.Builder(null, paused ? "Resume models now" : "Allow now", gatePi(who, id, "allow")).build())
                .addAction(new Notification.Action.Builder(null, paused ? "Cancel request" : "Deny", gatePi(who, id, "deny")).build())
                .build();
            nm.notify(gateNote(who, id), n);
        } catch (Throwable t) { Log.w("MeridianWork", "gate question failed: " + t); }
    }
    private void unask(String app, String id) {
        try { ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(gateNote(app, id)); } catch (Throwable ignored) { }
    }
    private PendingIntent gatePi(String app, String id, String answer) {
        Intent i = new Intent(this, GateAction.class).putExtra("app", app).putExtra("id", id).putExtra("answer", answer);
        return PendingIntent.getBroadcast(this, TermuxRunner.REQ.getAndIncrement(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /* ---------------------------------------------------------------- an engine's ask, to the app that has the engine */
    /** sender: the app Android named, or null when it named none (the desk refuses then); app: where the reply goes */
    private void ask(final String sender, final String app, final String id, final String body) {
        begin(app, id, label(app) + " asks another app");
        put(this, app, id, "running", "ask", "", 0, "", 0);
        go(app, id, () -> {
            final long t0 = System.currentTimeMillis(); final String key = app + ":" + id;
            String r = com.meridian.core.data.AskLine.answer(sender, body, () -> cancellationRequested(key) || self == null);
            put(WorkService.this, app, id, cancellationRequested(key) ? "cancelled" : "done", "ask", r, 0, "", System.currentTimeMillis() - t0);
            end(app, id);
        });
    }

    /* ---------------------------------------------------------------- shell through Core's helper */
    private void shell(final String app, final String id, final String cmd) {
        begin(app, id, label(app) + " command");
        put(this, app, id, "running", "shell", "", 0, "", 0);
        go(app, id, () -> {
            long t0 = System.currentTimeMillis();
            Elev.Result r = Elev.run(WorkService.this, cmd);
            put(WorkService.this, app, id, r.ok ? "done" : "error", "shell", r.out, r.code, r.err, System.currentTimeMillis() - t0);
            end(app, id);
        });
    }

    /* ---------------------------------------------------------------- starting model servers (engine/residency) */
    private static final Wake WAKE = new Wake();

    /**
     * a "route" job (DUPLICATES.md C1): where a model request for this job would go now, without sending it or holding it.
     * The router's own answer (Router.resolve with Core's probe and breaker), so a caller that builds its request for the
     * model on that port (Chat: adapters, sampling and thinking are per model) sends it to the port the router chose. A
     * dead connection there cools the port in the breaker; asked again, the router answers the next server of the chain.
     * text: the port ("0": none); route: { job, port, why, tried, model, measure, order }. models.choose (engine/router
     * meridian-router.js) is this for the pages; image, chars and text (the message itself) say what the request will need.
     */
    private void route(final String app, final boolean verified, final String id, final String job, final int pick, final boolean image, final int chars, final String text) {
        begin(app, id, label(app) + " route");
        go(app, id, new Runnable() { public void run() {
            long t0 = System.currentTimeMillis();
            try {
                Router.Route r = decide(job, app, verified, pick, image, image ? 0 : ModelFacts.tokens(chars), weigh(Topology.router(WorkService.this).table.job(job), text, true), t0, Topology.BREAKER);
                put(WorkService.this, app, id, r.none() ? "error" : "done", "route", String.valueOf(r.port), 0, r.none() ? "no-model: " + r.why : "",
                    System.currentTimeMillis() - t0, null, r.none() ? WorkRecord.route(job, 0, r.why, r.tried) : routed(job, r.port, r.why, r.tried, r.order));
            } catch (Throwable t) {
                put(WorkService.this, app, id, "error", "route", "0", 0, "Core could not route the job: " + t, System.currentTimeMillis() - t0);
            }
            end(app, id);
        } });
    }

    private static final PortStarts STARTS = new PortStarts();
    private static final String STARTS_FILE = "port.starts";
    private static boolean startsRead;
    /** the model ports' starts; the failures of an earlier Core are read once from its small file (PlatformKeeper keeps its own the same way) */
    static synchronized PortStarts starts(Context c) {
        if (!startsRead) {
            startsRead = true;
            final java.io.File f = new java.io.File(c.getApplicationContext().getFilesDir(), STARTS_FILE);
            STARTS.read(PlatformKeeper.read(f), System.currentTimeMillis());
            STARTS.changed = () -> { synchronized (STARTS_FILE) { PlatformKeeper.write(f, STARTS.text()); } };
        }
        return STARTS;
    }
    /** a start of a model ended: why it did not work is remembered, and what the Governor booked for it is free again */
    private void startEnded(int port, String why) {
        starts(this).ended(port, why, System.currentTimeMillis());
        if (why != null && why.isEmpty()) Topology.BREAKER.ok(port);   /* it is up: nothing skips it for a minute because it was down before */
        WakeGate g = GATE;
        if (g != null && why != null && !why.isEmpty() && PROBE.look(port) == Router.Health.DOWN) g.ended(this, port);
    }

    /** a "wake" job: start one server (a port, or a job's first port Core may start); the script's output is the result, and
     *  the record's route says which port and, when it does not run, why. A port is started once: a second wake waits for the
     *  first. fresh: its preset was just changed by the owner (Residency.wakeScript) */
    private void wake(final String app, final String id, final String jobOrPort, final boolean fresh) {
        final int port = Topology.residency(this).portOf(jobOrPort, engine());
        begin(app, id, label(app) + " model start");
        if (port == 0) {
            String why = jobOrPort.matches("\\d{4,5}") ? "Port " + jobOrPort + " is set to be started by hand: only you start it (Chat › Tweaks › Framework)." : "Core does not start \"" + jobOrPort + "\": it is no model server Core may start.";
            put(this, app, id, "error", "termux", "", 0, why, 0, null, WorkRecord.route(jobOrPort, 0, why, null)); end(app, id); return;
        }
        put(this, app, id, "running", "termux", "", 0, "", 0);
        go(app, id, () -> {
            final long t0 = System.currentTimeMillis();
            final String key = app + ":" + id;
            while (!WAKE.claim(port, System.currentTimeMillis())) {   /* another start of this port is under way */
                if (cancellationRequested(key)) { put(this, app, id, "cancelled", "termux", "", 0, "", System.currentTimeMillis() - t0); end(app, id); return; }
                try { Thread.sleep(Wake.LOOK_MS); } catch (InterruptedException e) { fail(app, id, "Core stopped before the model was started."); return; }
            }
            String text = "", err = "", why = "The start was stopped."; int code = 0; boolean cancelled = false;
            starts(this).begin(port);
            try {
                String script = wakeScript(port, engine(), fresh);
                if (script == null) err = "Core could not read port " + port + "'s preset in Termux.";
                else {
                    TermuxRunner.Streamed r = TermuxRunner.demanding(this, key, script, new TermuxStream.Listener() {
                        public void pid(int pid) { }
                        public void text(String s) { put(WorkService.this, app, id, "running", "termux", s, 0, "", System.currentTimeMillis() - t0); }
                    }, 30000);
                    text = r.text; err = r.err; code = r.code; cancelled = r.cancelled;
                }
                why = cancelled ? "" : PortStarts.words(port, text, err);
            } finally { startEnded(port, why); WAKE.done(port); }
            put(this, app, id, cancelled ? "cancelled" : err.length() > 0 ? "error" : "done", "termux", text, code, cancelled ? "" : err, System.currentTimeMillis() - t0, null, WorkRecord.route(jobOrPort, port, why, null));
            end(app, id);
        });
    }

    /** a "ports" job: every model port as it is now (text: CorePorts.state's JSON) */
    private void ports(final String app, final String id) {
        begin(app, id, label(app) + " looks at the models");
        go(app, id, () -> {
            long t0 = System.currentTimeMillis();
            try { put(this, app, id, "done", "ports", CorePorts.state(this), 0, "", System.currentTimeMillis() - t0); }
            catch (Throwable t) { Log.w("MeridianWork", "the ports were not read", t); put(this, app, id, "error", "ports", "", 0, "Core could not read the model ports. Open Core once, then try again.", 0); }
            end(app, id);
        });
    }

    /** a "sleep" job: stop one server for another engine (CorePorts.rest: only an idle one the owner lets sleep) */
    private void sleep(final String app, final String id, final int port) {
        begin(app, id, label(app) + " model stop");
        go(app, id, () -> {
            long t0 = System.currentTimeMillis();
            String why = CorePorts.rest(this, port);
            put(this, app, id, why.isEmpty() ? "done" : "error", "sleep", why.isEmpty() ? "STOPPED " + port : "", 0, why, System.currentTimeMillis() - t0, null, WorkRecord.route(String.valueOf(port), port, why, null));
            end(app, id);
        });
    }

    /** who admits a model start beside the Fit (Core's composition root hands the Governor in, hardware/memory-guard):
     *  admit answers null (go) or why not; leaving: the ports the start may stop first to make room (empty: it fits beside
     *  them); ended frees the port's share. null: no gate, the Fit alone decides. */
    public interface WakeGate { String admit(Context c, int port, long needMb, List<Integer> leaving); void ended(Context c, int port); }
    public static volatile WakeGate GATE;

    /** Heavy-job gate for builds, downloads, indexing and upkeep (wired by CoreApp to CoreGovernor). */
    public interface JobGate {
        long acquire(Context c, String job, String kind, long ramMb, int bigCores, boolean net, boolean mobileDataOk, boolean pausable, long maxMs, String[] whyOut);
        void release(Context c, long leaseId);
    }
    public static volatile JobGate JOB_GATE;
    private static final Map<String, Long> TERMUX_LEASES = new ConcurrentHashMap<>();
    static void releaseTermuxLease(Context c, String key) {
        Long id = TERMUX_LEASES.remove(key);
        JobGate g = JOB_GATE;
        if (id != null && id > 0 && g != null) g.release(c, id);
    }

    /** the start script for one port: its Fit made now from its own preset and model file (engine/residency PortFit), with
     *  the free memory Core read last; null when Termux did not answer */
    private String wakeScript(int port, String eng, boolean fresh) {
        TermuxRunner.Streamed f = TermuxRunner.whole(this, PortFit.factsScript(port), 30000);
        if (f.err.length() > 0) return null;
        PhoneReader.lease(this, "wake", true, null);
        JSONObject ph = PhoneReader.latest();
        long avail = ph == null ? -1 : ph.optLong("memAvail", -1024) / 1024;
        Fit.Result fit = PortFit.fit(f.text, avail, new Fit.Policy().virtual(ph == null ? -1 : ph.optLong("swapFree", -1024) / 1024));
        meridian.engine.residency.Residency res = Topology.residency(this);
        Set<Integer> busy = answering();
        WakeGate g = GATE;
        boolean known = fit != null && fit.needMb > 0 && fit.status != Fit.Status.UNKNOWN;   /* a need nobody knows is never started (the script says why) */
        if (g != null && known) {   /* the Fit says whether it fits; the Governor says whether it may, also when others stop first */
            String why = g.admit(this, port, fit.needMb, fit.canStart ? new ArrayList<Integer>() : res.mayStop(port, eng, busy));
            if (why != null) return "echo \"NOFIT the Governor: " + why.replace("\"", "'").replace("\n", " ") + "\"\n";
        }
        return res.wakeScript(port, eng, fit, fresh, busy);
    }

    /** the model ports that answer somebody at this moment: a start never stops one of them to make room */
    private Set<Integer> answering() {
        Set<Integer> out = new java.util.HashSet<>();
        for (int p : Topology.residency(this).ports()) {
            if (PORT_USE.isInUse(p) || (!PAUSED.contains(p) && PROBE.look(p) == Router.Health.BUSY)) out.add(p);
        }
        return out;
    }

    /** starts one server once (a second job for it waits for the same start) and waits until it answers; false when it did
     *  not (no preset, no memory: it stays down; or the wait ran out or the job was cancelled) */
    private boolean wakeWait(String app, String id, int port, String eng, List<String> tried) { return wakeWait(app, id, port, eng, tried, true); }
    /** start false: a server is there and loads its model already (somebody else started it): it is only waited for. The start script
     *  would end it and begin again */
    private boolean wakeWait(String app, String id, int port, String eng, List<String> tried, boolean start) {
        long t0 = System.currentTimeMillis(); final boolean mine = start && WAKE.claim(port, t0);   /* false: another job started it, and only that one ends the start */
        if (mine) {
            starts(this).begin(port);
            String script = wakeScript(port, eng, false);
            String e = script == null ? "its preset could not be read in Termux" : TermuxRunner.fireDemanding(this, script);
            if (e != null) { startEnded(port, PortStarts.words(port, "", e)); WAKE.done(port); tried.add(port + " not started: " + e); return false; }
        }
        Gate g = new Gate(port); String key = app + ":" + id; GATES.put(key, g);
        try {
            boolean seen = false;
            while (true) {
                try { Thread.sleep(Wake.LOOK_MS); } catch (InterruptedException ie) { break; }
                Router.Health h = PROBE.look(port);
                if (h == Router.Health.LOADING) seen = true;
                Wake.State st = Wake.step(h, seen, g.cancelled, System.currentTimeMillis() - t0);
                if (st == Wake.State.WAIT) continue;
                tried.add(Wake.note(port, st));
                if (mine) startEnded(port, st == Wake.State.STARTED || st == Wake.State.CANCELLED ? "" : "Port " + port + (st == Wake.State.NEVER ? " did not start. Start it in Core › Models to see why." : " was still loading its model after " + meridian.engine.residency.Residency.WAKE_MS / 1000 + " s."));
                return st == Wake.State.STARTED;
            }
            return false;
        } finally { GATES.remove(key); if (mine) WAKE.done(port); }
    }

    /**
     * a "turbo" job: Aurora's Turbo (engine/residency Turbo). on true: the port Aurora's job routes to now gets the cores
     * its model is fastest on (PhoneCores), every layer on the GPU and the largest context the Fit allows (up to 65,536), and Core restarts it; on false: the
     * preset's own values come back and Core restarts it; job "state": which ports have Turbo on ("on 8083" or "off").
     * Only Core restarts the port, and only when the memory allows it; a refusal changes nothing. Only the family can ask
     * (the service's signature permission), from Core's page or Aurora's window in any app.
     */
    private void turbo(final String app, final String id, final String job, final boolean on) {
        begin(app, id, "Aurora's Turbo");
        put(this, app, id, "running", "turbo", "", 0, "", 0);
        go(app, id, () -> {
            final long t0 = System.currentTimeMillis();
            try {
                TermuxRunner.Streamed st = TermuxRunner.stream(this, null, Turbo.stateScript(), null, 30000);
                if (st.err.length() > 0 || !st.text.contains("TURBO-STATE")) { fail(app, id, "Termux did not answer" + (st.err.length() > 0 ? ": " + st.err : ".")); return; }
                List<Integer> onPorts = Turbo.on(st.text);
                if ("state".equals(job)) {
                    put(this, app, id, "done", "turbo", onPorts.isEmpty() ? "off" : "on " + onPorts.get(0), 0, "", System.currentTimeMillis() - t0);
                    end(app, id); return;
                }
                List<String> tried = new ArrayList<>();
                if (!on) {
                    if (onPorts.isEmpty()) { put(this, app, id, "done", "turbo", "Turbo is already off.", 0, "", System.currentTimeMillis() - t0); end(app, id); return; }
                    int port = onPorts.get(0);
                    put(this, app, id, "running", "turbo", "Port " + port + " goes back to its own preset and restarts: this takes 1 to 4 minutes.", 0, "", System.currentTimeMillis() - t0);
                    TermuxRunner.Streamed off = TermuxRunner.stream(this, null, Turbo.offScript(port), null, 30000);
                    if (!off.text.contains("TURBO-SET " + port) && !off.text.contains("TURBO-OFF-ALREADY")) { fail(app, id, "Turbo could not be turned off: " + last(off.text, off.err)); return; }
                    boolean up = wakeWait(app, id, port, engine(), tried);
                    put(this, app, id, up ? "done" : "error", "turbo", "Turbo is off: port " + port + " runs with its own preset again.", 0,
                        up ? "" : "Port " + port + " did not answer after the restart: " + String.join("; ", tried), System.currentTimeMillis() - t0);
                    end(app, id); return;
                }
                if (!onPorts.isEmpty()) { put(this, app, id, "done", "turbo", "Turbo is already on (port " + onPorts.get(0) + ").", 0, "", System.currentTimeMillis() - t0); end(app, id); return; }
                Router.Route r = decide("aurora", app, true, 0, false, 0, 0, t0, null);
                if (r.none()) { fail(app, id, "Aurora's model is not running now, so Turbo has no port to change. Start it in Core › Models, then turn Turbo on."); return; }
                int port = r.port;
                TermuxRunner.Streamed f = TermuxRunner.whole(this, PortFit.factsScript(port), 30000);
                if (f.err.length() > 0) { fail(app, id, "Core could not read port " + port + "'s preset in Termux: " + f.err); return; }
                PhoneReader.lease(this, "turbo", true, null);
                JSONObject ph = PhoneReader.latest();
                for (int i = 0; ph == null && i < 16; i++) { Thread.sleep(500); ph = PhoneReader.latest(); }   /* the first reading takes a moment */
                long avail = ph == null ? -1 : ph.optLong("memAvail", -1024) / 1024;
                Turbo.Cores cores = PhoneCores.forModel(PortFit.model(f.text));
                Turbo.Plan plan = Turbo.on(f.text, avail, cores, true, new Fit.Policy().virtual(ph == null ? -1 : ph.optLong("swapFree", -1024) / 1024));
                if (!plan.ok) { fail(app, id, plan.why); return; }
                put(this, app, id, "running", "turbo", "Restarting port " + port + " with Turbo: this takes 1 to 4 minutes. " + plan.words(), 0, "", System.currentTimeMillis() - t0);
                TermuxRunner.Streamed set = TermuxRunner.stream(this, null, Turbo.onScript(plan), null, 30000);
                if (!set.text.contains("TURBO-SET " + port)) { fail(app, id, "Turbo was not set, and the preset is as it was: " + last(set.text, set.err)); return; }
                boolean up = wakeWait(app, id, port, engine(), tried);
                long s = (System.currentTimeMillis() - t0 + 500) / 1000;
                put(this, app, id, up ? "done" : "error", "turbo", "Turbo is on. " + plan.words() + (up ? " Port " + port + " answered again after " + s + " s." : ""), 0,
                    up ? "" : "Port " + port + " did not answer after the restart: " + String.join("; ", tried) + ". Turn Turbo off to go back.", System.currentTimeMillis() - t0);
                end(app, id);
            } catch (Throwable t) { fail(app, id, "Turbo stopped: " + t); }
        });
    }
    private static String last(String text, String err) {
        if (err != null && err.length() > 0) return err;
        String[] l = (text == null ? "" : text.trim()).split("\n");
        return l.length == 0 ? "no answer" : l[l.length - 1];
    }

    /* ---------------------------------------------------------------- Termux jobs */
    /** a Termux job's name at the Governor: this, its kind, and the job's own key (app:id) */
    private static final String JOB = "termux-";
    /** the Governor pauses a Termux job (on) or lets it go on; false: not one, or it cannot be paused now */
    public static boolean holdJob(String name, boolean on) {
        int at = name == null || !name.startsWith(JOB) ? -1 : name.indexOf(':');
        return at > 0 && TermuxRunner.hold(name.substring(at + 1), on);
    }
    /** Heat Guard for work that is about to start (wired by CoreApp to hardware/memory-guard Heat): why this kind stands still now, "" to go on */
    public interface HeatGate { String why(String work); void waits(Context c, String work); }
    public static volatile HeatGate HEAT;
    /**
     * Waits until Heat Guard lets this kind of work go on; the app's record says why it waits (gate "hot"), so its own time
     * limits stand still too. kind: the work when the app has no long task of its own (HeatWork). false: stopped meanwhile.
     */
    private boolean cooled(String app, String id, String wire, String kind) {
        HeatGate h = HEAT; Object[] t = Leases.TASKS.get(app);
        String work = meridian.core.work.HeatWork.of(t == null ? "" : String.valueOf(t[1]), kind), key = app + ":" + id, said = "";
        if (h == null || work.isEmpty()) return true;
        while (true) {
            String why = h.why(work);
            if (why == null || why.isEmpty()) { if (!said.isEmpty()) put(this, app, id, "running", wire, "", 0, "", 0); return true; }
            if (cancellationRequested(key)) { put(this, app, id, "cancelled", wire, "", 0, "", 0); end(app, id); return false; }
            if (said.isEmpty()) h.waits(this, work);
            if (!why.equals(said)) { said = why; put(this, app, id, "running", wire, "", 0, "", 0, WorkRecord.hot(why), null); }
            try { Thread.sleep(2000); } catch (InterruptedException e) { put(this, app, id, "cancelled", wire, "", 0, "", 0); end(app, id); return false; }
        }
    }
    private long acquireTermuxLease(String app, String id, TermuxJobClass.Kind cls, String[] whyOut) {
        JobGate g = JOB_GATE;
        if (cls == null || !cls.needsGovernor() || g == null) return -1L;
        return g.acquire(this, JOB + cls.govKind + ":" + app + ":" + id, cls.govKind,
            cls.ramMb, cls.bigCores, cls.net, cls.mobileDataOk, cls.pausable, 0L, whyOut);
    }

    private void termux(final String app, final String id, final String script, final TermuxJobClass.Kind jobKind) {
        begin(app, id, label(app) + " job in Termux");
        put(this, app, id, "running", "termux", "", 0, "", 0);
        go(app, id, () -> {
            if (!cooled(app, id, "termux", jobKind == null || !jobKind.needsGovernor() ? "" : jobKind == TermuxJobClass.Kind.TEST ? "tests" : "jobs")) return;
            String[] why = new String[1];
            long lease = acquireTermuxLease(app, id, jobKind, why);
            if (lease == 0L) { fail(app, id, "Governor held back Termux job: " + why[0]); return; }
            String key = app + ":" + id;
            if (lease > 0L) TERMUX_LEASES.put(key, lease);
            long t0 = System.currentTimeMillis();
            TermuxRunner.Streamed r = TermuxRunner.apart(WorkService.this, key, TermuxJobClass.onItsCores(jobKind, script));
            if (r != null) {
                put(WorkService.this, app, id, r.cancelled ? "cancelled" : r.err.length() > 0 ? "error" : "done", "termux", r.text, r.code, r.cancelled ? "" : r.err.length() > 0 ? r.err : r.errText, System.currentTimeMillis() - t0);
                releaseTermuxLease(WorkService.this, key); end(app, id); return;
            }
            TermuxRunner.allowed(WorkService.this);
            String e = TermuxRunner.start(WorkService.this, app, id, TermuxJobClass.onItsCores(jobKind, script));
            if (e != null) { releaseTermuxLease(WorkService.this, key); fail(app, id, e); }
        });
    }

    private void termuxStream(final String app, final String id, final String script, final TermuxJobClass.Kind jobKind) {
        begin(app, id, label(app) + " job in Termux");
        put(this, app, id, "running", "termux", "", 0, "", 0);
        go(app, id, () -> {
            if (!cooled(app, id, "termux", jobKind == null || !jobKind.needsGovernor() ? "" : jobKind == TermuxJobClass.Kind.TEST ? "tests" : "jobs")) return;
            String[] why = new String[1];
            long lease = acquireTermuxLease(app, id, jobKind, why);
            if (lease == 0L) { fail(app, id, "Governor held back Termux job: " + why[0]); return; }
            try { streamJob(app, id, TermuxJobClass.onItsCores(jobKind, script)); }
            finally {
                JobGate g = JOB_GATE;
                if (lease > 0L && g != null) g.release(WorkService.this, lease);
            }
        });
    }

    /** a streaming Termux job to its end, on the calling worker thread */
    private void streamJob(final String app, final String id, String script) {
        final long t0 = System.currentTimeMillis();
        TermuxRunner.Streamed r = TermuxRunner.stream(this, app + ":" + id, script, new TermuxStream.Listener() {
            public void pid(int pid) { }
            public void text(String s) { put(WorkService.this, app, id, "running", "termux", s, 0, "", System.currentTimeMillis() - t0); }
        }, 30000);
        put(this, app, id, r.cancelled ? "cancelled" : r.err.length() > 0 ? "error" : "done", "termux", r.text, r.code, r.cancelled ? "" : r.err, System.currentTimeMillis() - t0);
        end(app, id);
    }

    /** a job's work on Core's job threads; a full line ends the job at once with the reason */
    private void go(String app, String id, Runnable work) {
        String full = pool.run(new WorkJob(app, id, work));
        if (full != null) fail(app, id, "Core is busy: " + full);
    }

    private void fail(String app, String id, String err) { put(this, app, id, "error", "termux", "", 0, err, 0); end(app, id); }

    /** TermuxDone wrote a job's answer */
    static void termuxEnded(Context c, String app, String id, boolean ok, String out) {
        String key = app + ":" + id;
        RUNNING.remove(key);
        TermuxCancellation.finish(key);
        releaseTermuxLease(c, key);
        Hooks hk = hooks;
        if (hk != null) try { hk.termuxDone(c, app, id, ok, out); } catch (Throwable ignored) { }
        if (self != null) self.done();
    }
}
