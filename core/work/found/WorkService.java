// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/work/WorkService.java, whole file (lines 1-912)
package com.meridian.core.work;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Log;

import com.meridian.core.data.FamilyDataProvider;
import app.meridian.core.bridge.CoreRuntime;
import com.meridian.core.peer.PeerModelTaskPolicy;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.SecureRandom;
import java.net.URL;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 2.5.0: Meridian Core runs the family's long work, so closing an app never kills it. An app that is on screen starts this service
 * (startForegroundService, action com.meridian.core.WORK; only apps with the family key: permission com.meridian.permission.CORE).
 * Progress and results go to Core's shared data, namespace work.<app>, key = the job id:
 *   {"state": "running" | "done" | "error" | "cancelled", "kind", "text", "code", "err", "ms", "at"}
 * so the app sees them at once when open (change notice) or when opened again.
 *
 * Kinds (extra "kind"):
 *   http    POST "body" to "url" (local model servers and https), "headers" JSON; "stream": text grows while it streams;
 *           an empty "body" is a GET
 *   shell   "cmd" through Core's elevation helper (the same runCommand every app uses)
 *   termux  "script" in Termux (RUN_COMMAND, background); the result comes back to Core (TermuxDone). With "stream" the output
 *           comes to Core while it runs (Termux pipes it to a one-time local socket that only accepts the job's own random token),
 *           text grows and ends with "exit N", like Parallel's own runner; cancel stops the job in Termux
 *   watch   "on" true/false: Gaming's game profiles (shared data gaming/profiles): when a game with a profile comes to the front,
 *           Core saves the current settings and applies the profile; when it leaves, Core puts them back
 *   cancel  stops job "id"
 *
 * 2.6.58 shared model servers (ModelGate): an http job of another app to one of Chat's model servers (8080, 8081, 8082) waits
 * while that server is busy. The job stays "running" with a "gate" field ({port, state: "waiting"}), so every app that waits
 * for "running" to end keeps working unchanged; Core asks on the phone (Allow / Deny) and sends it at once when allowed or as
 * soon as the server is free. Chat's own jobs are never held.
 * The service runs in the foreground (one notification) while any job or the watch runs, and stops itself when none is left.
 */
public class WorkService extends Service {
    public static final String ACTION = "com.meridian.core.WORK";
    private static final int NOTE = 7410;
    private static final ExecutorService POOL = Executors.newCachedThreadPool();
    private static final Map<String, HttpURLConnection> LIVE = new ConcurrentHashMap<String, HttpURLConnection>();
    private static final Map<String, String> REMOTE_TASKS = new ConcurrentHashMap<String, String>();
    static final Map<String, String> RUNNING = new ConcurrentHashMap<String, String>();   // app:id -> label
    private static WorkService self;
    private HandlerThread watchThread;
    private Handler watch;
    private String watchPkg = "";

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() { super.onCreate(); self = this; }

    @Override
    public void onDestroy() { if (watchThread != null) watchThread.quitSafely(); for (String a : TASKS.keySet()) dropLease(a); self = null; super.onDestroy(); }

    @Override
    public int onStartCommand(Intent in, int flags, int startId) {
        foreground("Meridian Core is working");
        if (in == null || !ACTION.equals(in.getAction())) { done(); return START_NOT_STICKY; }
        String kind = str(in, "kind"), app = clean(str(in, "app")), id = clean(str(in, "id"));
        /* 3.0.30: the sender is the package Android recorded on the "who" PendingIntent, not the "app" extra it wrote itself.
           A family app that names another app is corrected to itself; one Core cannot confirm is never treated as Chat. */
        String real = sender(in);
        boolean verified = real != null && real.equals(app);
        if (real != null && !real.equals(app)) { Log.w("MeridianWork", "app \"" + app + "\" corrected to \"" + real + "\""); app = real; verified = true; }
        if ("watch".equals(kind)) { setWatch(in.getBooleanExtra("on", false)); done(); return START_NOT_STICKY; }
        if ("cancel".equals(kind)) { cancel(app, id); done(); return START_NOT_STICKY; }
        if ("phone".equals(kind)) { phoneLease(app, in.getBooleanExtra("on", true)); done(); return START_NOT_STICKY; }
        if ("lease".equals(kind)) { taskLease(app, in.getBooleanExtra("on", false), str(in, "why")); done(); return START_NOT_STICKY; }
        if (app.length() == 0 || id.length() == 0) { done(); return START_NOT_STICKY; }
        if ("http".equals(kind)) http(app, verified, id, str(in, "url"), str(in, "job"), str(in, "path"), str(in, "body"), str(in, "headers"), in.getBooleanExtra("stream", false));
        else if ("shell".equals(kind)) shell(app, id, str(in, "cmd"));
        else if ("termux".equals(kind)) { if (in.getBooleanExtra("stream", false)) termuxStream(app, id, str(in, "script")); else termux(app, id, str(in, "script")); }
        else if ("wake".equals(kind)) wake(app, id, str(in, "job"));
        done();
        return START_NOT_STICKY;
    }

    private static String str(Intent i, String k) { String v = i.getStringExtra(k); return v == null ? "" : v; }
    /** The family app that made the intent's "who" PendingIntent (Android's record of the creator), or null. */
    @SuppressWarnings("deprecation")
    private static String sender(Intent in) {
        try {
            Object o = in.getParcelableExtra("who");
            if (!(o instanceof PendingIntent)) return null;
            return com.meridian.core.data.PortRules.appOf(((PendingIntent) o).getCreatorPackage());
        } catch (Throwable t) { return null; }
    }
    private static String clean(String s) { return s.replaceAll("[^A-Za-z0-9_.:-]", "").substring(0, Math.min(64, s.replaceAll("[^A-Za-z0-9_.:-]", "").length())); }

    /* ---------------------------------------------------------------- results in Core's shared data */
    static void put(Context c, String app, String id, String state, String kind, String text, int code, String err, long ms) {
        put(c, app, id, state, kind, text, code, err, ms, null);
    }
    /** gate: the tlm.work "gate" field while a job is held for one of Chat's model servers ({port, state, role}), or null */
    static void put(Context c, String app, String id, String state, String kind, String text, int code, String err, long ms, JSONObject gate) {
        put(c, app, id, state, kind, text, code, err, ms, gate, null);
    }
    /** route: Core's routing record of a model job ({job, port, why, tried}), or null */
    static void put(Context c, String app, String id, String state, String kind, String text, int code, String err, long ms, JSONObject gate, JSONObject route) {
        try {
            JSONObject o = new JSONObject();
            o.put("state", state).put("kind", kind).put("text", text == null ? "" : text).put("code", code).put("err", err == null ? "" : err.length() > 4000 ? err.substring(err.length() - 4000) : err)
             .put("ms", ms).put("at", System.currentTimeMillis());
            if (gate != null) o.put("gate", gate);
            if (route != null) o.put("route", route);
            /* the tlm.work.<app> port, one entry per job (docs/ports.json); Core's own write passes the same rules (PortRules) */
            android.os.Bundle r = FamilyDataProvider.publish(c, "tlm.work." + app, id, o.toString());
            if (r.getString("err") != null) {
                /* refused (too large, bad field): the app gets a plain error instead of waiting for ever */
                JSONObject e = new JSONObject();
                e.put("state", "error").put("kind", kind).put("text", "").put("code", code).put("err", "Core could not keep the result: " + r.getString("err"))
                 .put("ms", ms).put("at", System.currentTimeMillis());
                FamilyDataProvider.publish(c, "tlm.work." + app, id, e.toString());
            }
        } catch (Throwable ignored) { }
    }
    /** the tlm.watch port: watching or not, and the game whose profile is applied now ("" when none).
     *  watchOn is set by setWatch only; enter() and leave() run later on the watch thread and keep it as it is,
     *  so turning the watch off is never followed by an "on" from the last leave(). */
    private volatile boolean watchOn = false;
    private void watchState(boolean on, String game) {
        try { FamilyDataProvider.publish(this, "tlm.watch", new JSONObject().put("on", on).put("game", game == null ? "" : game).toString()); } catch (Throwable ignored) { }
    }

    private void begin(String app, String id, String label) { RUNNING.put(app + ":" + id, label); foreground(label); }

    private void end(String app, String id) { RUNNING.remove(app + ":" + id); done(); }

    /** stays in the foreground while work runs; stops when none is left */
    private void done() {
        if (!RUNNING.isEmpty() || watch != null || phoneOn() || !TASKS.isEmpty()) {
            foreground(!TASKS.isEmpty() ? leaseText() : RUNNING.isEmpty() ? "Watching game profiles" : RUNNING.values().iterator().next()); return;
        }
        try { stopForeground(Service.STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) { }
        stopSelf();
    }

    private void foreground(String text) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel("core_work", "Meridian Core work", NotificationManager.IMPORTANCE_LOW));
            Notification n = new Notification.Builder(this, "core_work").setSmallIcon(app.meridian.core.R.drawable.ic_stat_meridian)
                .setContentTitle("Meridian Core").setContentText(text).setOngoing(true).setOnlyAlertOnce(true).build();
            startForeground(NOTE, n);
        } catch (Throwable t) {
            /* e.g. ForegroundServiceStartNotAllowedException (API 31+) when the caller was not on screen; visible in logcat */
            Log.w("MeridianWork", "startForeground failed: " + t);
        }
    }

    /* ---------------------------------------------------------------- http (model answers, NullCloud streams) */
    /** 3.0.30: llama-server's state for ModelGate: a paused model or one another Core job streams from counts as busy */
    static final ModelGate.Probe PROBE = new ModelGate.Probe() {
        public ModelGate.Health look(int port) {
            if (PAUSED.contains(port)) return ModelGate.Health.BUSY;
            String base = "http://127.0.0.1:" + port;
            String[] h = quickGet(base + "/health");
            int hc = Integer.parseInt(h[0]);
            if (hc == 0) return ModelGate.Health.DOWN;
            String[] sl = quickGet(base + "/slots");
            ModelGate.Health r = ModelGate.health(hc, h[1], Integer.parseInt(sl[0]), sl[1]);
            if (r == ModelGate.Health.UP && IN_USE.containsValue(port)) return ModelGate.Health.BUSY;
            return r;
        }
    };
    private static JSONObject routeJson(String job, int port, String why, java.util.List<String> tried) {
        JSONObject o = new JSONObject();
        try {
            o.put("job", job).put("port", port).put("why", why == null ? "" : why.length() > 400 ? why.substring(0, 400) : why);
            JSONArray t = new JSONArray(); for (String x : tried) t.put(x.length() > 80 ? x.substring(0, 80) : x);
            o.put("tried", t);
        } catch (Throwable ignored) { }
        return o;
    }
    /** the app that owns a declared model server (docs/ports.json models), or null when the port is not one */
    private static String serverOwner(int port) {
        for (String[] s : ModelRoles.SERVERS) if (String.valueOf(port).equals(s[0])) return s[1];
        return null;
    }

    /**
     * job empty: url is the address (a page, an https service, or Chat's own call to its own server).
     * job set: a model request; path is the server path ("/v1/chat/completions") and ModelGate picks the server. A chain job
     * moves to the next server when the chosen one fails before answering; a job with no server left ends "error" with
     * err "no-model: why" and its route, so the caller can go on without a model.
     */
    private void http(final String app, final boolean verified, final String id, final String url0, final String job, final String path, final String body, final String headers, final boolean stream) {
        final boolean routed = job.length() > 0;
        if (routed && !ModelGate.safePath(path)) { put(this, app, id, "error", "http", "", 0, "Core refused the path of this model request.", 0); return; }
        if (!routed && !WorkUrls.allowed(url0)) { put(this, app, id, "error", "http", "", 0, "Only a model on this phone or an https address.", 0); return; }
        /* a model server is reached by a job; only the app that runs it (Chat 8080-8082, NullCloud 8083) may name its address */
        final int direct = routed ? 0 : ModelGate.loopbackPort(url0);
        final String owner = direct > 0 ? serverOwner(direct) : null;
        if (owner != null && !(verified && owner.equals(app))) {
            put(this, app, id, "error", "http", "", 0, "A model request names a job, not a port: Core picks the server (docs/ports.json models).", 0);
            return;
        }
        begin(app, id, label(app) + " answer");
        put(this, app, id, "running", "http", "", 0, "", 0);
        POOL.execute(new Runnable() { public void run() {
            long t0 = System.currentTimeMillis();
            String url = url0; int port = direct; JSONObject route = null;
            java.util.List<String> tried = new java.util.ArrayList<String>();
            boolean hold;
            if (routed) {
                ModelGate.Route r = ModelGate.resolve(job, app, verified, PROBE, ModelGate.BREAKER, t0);
                tried.addAll(r.tried);
                /* 3.0.37 the Framework: no server for the job, so Core starts the first one of its order that may be started
                   (keep always or demand) and waits for it; then the job is routed again */
                if (r.none()) {
                    String eng = FamilyDataProvider.portData(WorkService.this, "prm.engine", null);
                    int w = Residency.target(job, PROBE, eng);
                    if (w > 0) {
                        put(WorkService.this, app, id, "running", "http", "", 0, "", System.currentTimeMillis() - t0, null, routeJson(job, w, "starting the " + ModelGate.role(w) + " on " + w, tried));
                        if (wakeWait(app, id, w, eng, tried)) { ModelGate.BREAKER.release(w); r = ModelGate.resolve(job, app, verified, PROBE, ModelGate.BREAKER, System.currentTimeMillis()); tried.addAll(r.tried); }
                    }
                }
                if (r.none()) {
                    put(WorkService.this, app, id, "error", "http", "", 0, "no-model: " + r.why, 0, null, routeJson(job, 0, r.why, tried));
                    end(app, id);
                    return;
                }
                port = r.port; url = "http://127.0.0.1:" + port + path; hold = r.hold;
                route = routeJson(job, port, r.why, tried);
                put(WorkService.this, app, id, "running", "http", "", 0, "", 0, null, route);
            } else {
                /* a paused model holds every job, Chat's own too: it cannot answer until it continues */
                hold = direct > 0 && (PAUSED.contains(direct) || ModelGate.heldPort(verified ? app : "", url, ModelGate.chatPorts(FamilyDataProvider.portData(WorkService.this, "prm.engine", null))) > 0);
            }
            if (port > 0 && PAUSED.contains(port)) hold = true;
            if (hold) {
                GATES.put(app + ":" + id, new Gate(port));
                String why = hold(app, id, port);
                if (why != null) {
                    boolean stopped = why.length() == 0;
                    put(WorkService.this, app, id, stopped ? "cancelled" : "error", "http", "", 0, stopped ? "" : why, 0, null, route);
                    end(app, id);
                    return;
                }
            }
            /* 3.0.00: the owner's internet switches (Core > Helpers & heat limits): loopback always, the internet only when on */
            if (!com.meridian.core.mind.Mind.netAllowed(WorkService.this, url)) {
                put(WorkService.this, app, id, "error", "http", "", 0, "Offline: the internet is switched off in Meridian Core", 0);
                end(app, id);
                return;
            }
            final String jobKey = app + ":" + id;
            StringBuilder sb = new StringBuilder();
            int code = 0; String err = ""; boolean woke = false;
            while (true) {
                HttpURLConnection c = null;
                sb.setLength(0); code = 0; err = "";
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    LIVE.put(jobKey, c);
                    int lp = ModelGate.loopbackPort(url);
                    if (lp > 0) IN_USE.put(jobKey, lp);
                    c.setConnectTimeout(8000); c.setReadTimeout(900000);
                    final boolean get = body == null || body.isEmpty();   /* 3.0.00: no body = GET (e.g. llama-server /lora-adapters) */
                    if (get) c.setRequestMethod("GET");
                    else { c.setRequestMethod("POST"); c.setDoOutput(true); }
                    c.setRequestProperty("Content-Type", "application/json");
                    if (stream) c.setRequestProperty("Accept", "text/event-stream");
                    if (headers.length() > 0) {
                        JSONObject h = new JSONObject(headers);
                        for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); c.setRequestProperty(k, h.optString(k)); }
                    }
                    if (!get) { OutputStream os = c.getOutputStream(); os.write(body.getBytes("UTF-8")); os.close(); }
                    code = c.getResponseCode();
                    InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (is != null) {
                        Reader rd = new InputStreamReader(is, "UTF-8");
                        char[] buf = new char[8192]; int n; long last = 0;
                        while ((n = rd.read(buf)) > 0) {
                            sb.append(buf, 0, n);
                            long now = System.currentTimeMillis();
                            if (stream && now - last > 250) { last = now; put(WorkService.this, app, id, "running", "http", sb.toString(), code, "", now - t0, null, route); }
                        }
                        rd.close();
                    }
                } catch (Throwable t) { err = t.getClass().getSimpleName() + ": " + t.getMessage(); }
                finally { if (c != null) try { c.disconnect(); } catch (Throwable ignored) { } IN_USE.remove(jobKey); }
                if (!routed && direct > 0 && owner != null && code == 0 && !woke && LIVE.containsKey(jobKey) && ModelGate.failover(code, err, "") && url.contains("/completion")) {
                    /* 3.0.37 an app's own server slept (Framework, idle minutes): Core starts it and asks once more */
                    woke = true;
                    String eng = FamilyDataProvider.portData(WorkService.this, "prm.engine", null);
                    if (Residency.wakeable(direct, eng) && PROBE.look(direct) == ModelGate.Health.DOWN && wakeWait(app, id, direct, eng, tried)) continue;
                }
                if (!routed || !LIVE.containsKey(jobKey)) break;
                if (!ModelGate.job(job).chain()) break;   /* a seat has no next server: its answer, or its error, is the result */
                if (!ModelGate.failover(code, err, sb.toString()) || (stream && code > 0 && code < 400 && sb.length() > 0)) {
                    if (code > 0 && code < 500) ModelGate.BREAKER.ok(port);
                    break;
                }
                /* the server failed before it answered: it is skipped for a while (a too-small context is not its fault) */
                boolean contextOnly = code == 400;
                if (!contextOnly) ModelGate.BREAKER.fail(port, System.currentTimeMillis());
                tried.add(port + (contextOnly ? " context too small" : " failed: " + (code > 0 ? "HTTP " + code : err)));
                int next = ModelGate.after(job, port, PROBE, ModelGate.BREAKER, System.currentTimeMillis(), tried);
                if (next == 0) {
                    String why = "no model could answer \"" + job + "\": going on without one";
                    route = routeJson(job, 0, why, tried);
                    if (code == 0 || code >= 500) { err = "no-model: " + why; code = 0; sb.setLength(0); }
                    break;
                }
                port = next; url = "http://127.0.0.1:" + port + path;
                route = routeJson(job, port, "", tried);
                put(WorkService.this, app, id, "running", "http", "", 0, "", System.currentTimeMillis() - t0, null, route);
            }
            boolean wasCancelled = !LIVE.containsKey(jobKey);
            if (!wasCancelled && !routed && !stream && code == 0 && err.length() > 0 && CoreRuntime.peerInferenceEnabled() && peerInferenceEligible(url, body, headers)) {
                put(WorkService.this, app, id, "running", "http", "Local model unreachable; trying paired Core…", 0, "", System.currentTimeMillis() - t0);
                try {
                    JSONObject remote = remoteModelFallback(jobKey, app, id, body, t0);
                    code = remote.optInt("code", 0);
                    sb.setLength(0); sb.append(remote.optString("text", ""));
                    err = remote.optString("error", "");
                    String state = remote.optString("state", "error");
                    if ("done".equals(state)) err = "";
                    else if ("cancelled".equals(state)) err = "";
                    else if (err.length() == 0) err = "Remote model task " + state;
                } catch (Throwable remoteError) {
                    err = "Local model failed (" + err + "); peer fallback failed: " + remoteError.getClass().getSimpleName() + ": " + String.valueOf(remoteError.getMessage());
                } finally { REMOTE_TASKS.remove(jobKey); }
            }
            if (wasCancelled && routed && port > 0) ModelGate.BREAKER.release(port);
            boolean cancelled = LIVE.remove(jobKey) == null;
            /* 3.0.32 the pulse: a model job ModelGate routed, and how it ended (a cancelled one says nothing) */
            if (routed && !cancelled) {
                boolean good = err.length() == 0 && code > 0 && code < 400;
                com.meridian.core.mind.Beat.mark(WorkService.this, "core.modelgate", good, System.currentTimeMillis() - t0,
                    "\"" + job + "\" " + (port > 0 ? "on " + port : "without a model"), good ? null : (err.length() > 0 ? err : "HTTP " + code));
            }
            put(WorkService.this, app, id, cancelled ? "cancelled" : err.length() > 0 || code >= 400 ? "error" : "done", "http", sb.toString(), code, err, System.currentTimeMillis() - t0, null, route);
            end(app, id);
        } });
    }

    /** Fail over only a non-streaming OpenAI-compatible chat completion with no caller-supplied headers. */
    private static boolean peerInferenceEligible(String url, String body, String headers) { return PeerModelTaskPolicy.eligible(url, body, headers); }
    private JSONObject remoteModelFallback(String jobKey, String app, String id, String body, long t0) throws Exception {
        JSONObject started = CoreRuntime.peerModelStart(body, 3000L);
        String taskId = started.optString("taskId", "");
        if (taskId.isEmpty()) throw new IllegalStateException("Paired Core did not return task id");
        REMOTE_TASKS.put(jobKey, taskId);
        if (!LIVE.containsKey(jobKey)) { CoreRuntime.peerModelCancel(taskId, 3000L); throw new InterruptedException("Cancelled"); }
        long deadline = System.currentTimeMillis() + 12 * 60 * 1000L;
        while (System.currentTimeMillis() < deadline) {
            if (!LIVE.containsKey(jobKey)) { CoreRuntime.peerModelCancel(taskId, 3000L); throw new InterruptedException("Cancelled"); }
            JSONObject result;
            try { result = CoreRuntime.peerModelPoll(taskId, 4000L); }
            catch (Exception pollFailure) { try { CoreRuntime.peerModelCancel(taskId, 3000L); } catch (Throwable ignored) { } throw pollFailure; }
            String state = result.optString("state", "unknown");
            if ("done".equals(state) || "error".equals(state) || "cancelled".equals(state) || "unknown".equals(state)) return result;
            put(this, app, id, "running", "http", "Remote inference " + state, 0, "", System.currentTimeMillis() - t0);
            try { Thread.sleep(750); } catch (InterruptedException e) { Thread.currentThread().interrupt(); CoreRuntime.peerModelCancel(taskId, 3000L); throw e; }
        }
        CoreRuntime.peerModelCancel(taskId, 3000L);
        throw new java.net.SocketTimeoutException("Remote inference timed out after 12 minutes");
    }

    private void cancel(String app, String id) {
        Gate g = GATES.get(app + ":" + id);
        if (g != null) { g.cancelled = true; synchronized (g) { g.notifyAll(); } }
        String key = app + ":" + id;
        HttpURLConnection c = LIVE.remove(key);
        if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
        String remote = REMOTE_TASKS.remove(key);
        if (remote != null) try { CoreRuntime.peerModelCancel(remote, 3000L); } catch (Throwable ignored) { }
        Integer pid = PIDS.remove(app + ":" + id);
        if (pid != null) runTermux("kill -TERM " + pid + " 2>/dev/null; pkill -TERM -P " + pid + " 2>/dev/null; true", null);
    }

    /* ---------------------------------------------------------------- Chat's model servers, shared (ModelGate) */
    /** a held job: its port and the owner's answer */
    static final class Gate {
        final int port; volatile boolean allowed, denied, cancelled, asked;
        Gate(int port) { this.port = port; }
    }
    static final Map<String, Gate> GATES = new ConcurrentHashMap<String, Gate>();   // app:id -> held job
    static final Map<String, Integer> IN_USE = new ConcurrentHashMap<String, Integer>();   // app:id -> loopback port it streams from now
    /** 3.0.00: Chat's model ports stopped while a game is in front (Gaming's helper, GamePosture): every job to them waits */
    static final java.util.Set<Integer> PAUSED = java.util.Collections.newSetFromMap(new ConcurrentHashMap<Integer, Boolean>());
    private void wakeGates() { for (Gate g : GATES.values()) synchronized (g) { g.notifyAll(); } }

    /** Holds the job until its Chat server is free or the owner allows it. null: go; "": stopped (cancel); else why not (Deny, or busy too long). */
    private String hold(String app, String id, int port) {
        String key = app + ":" + id;
        Gate g = GATES.get(key);
        if (g == null) return null;
        long t0 = System.currentTimeMillis();
        try {
            while (true) {
                boolean paused = PAUSED.contains(port);
                boolean busy = paused || serverBusy(port) || portInUse(port, key);
                ModelGate.Step step = ModelGate.next(busy, paused, g.allowed, g.denied, g.cancelled, System.currentTimeMillis() - t0);
                if (step == ModelGate.Step.GO) {
                    if (g.asked) gateState(app, id, port, g.allowed ? "allowed" : "free");
                    return null;
                }
                if (step == ModelGate.Step.CANCELLED) return "";
                if (step == ModelGate.Step.DENIED) { gateState(app, id, port, "denied"); return "Not allowed: Chat's " + ModelGate.role(port) + " on " + port + " stays with Chat."; }
                if (step == ModelGate.Step.TIMEOUT) return "Chat's " + ModelGate.role(port) + " on " + port + " stayed busy for 10 minutes. Try again later, or use the app's own model.";
                if (!g.asked) { g.asked = true; gateState(app, id, port, paused ? "paused" : "waiting"); ask(app, id, port); }
                synchronized (g) { try { g.wait(ModelGate.POLL_MS); } catch (InterruptedException e) { return ""; } }
            }
        } finally {
            GATES.remove(key);
            unask(app, id);
        }
    }

    /** the owner's answer from the question on the phone (GateAction) */
    private void gateAnswer(String app, String id, boolean allow) {
        Gate g = GATES.get(app + ":" + id);
        if (g == null) return;
        if (allow) g.allowed = true; else g.denied = true;
        /* Allow on a paused model is "resume now": the models continue and keep their own cores again */
        if (allow && PAUSED.contains(g.port)) resumeModels();
        synchronized (g) { g.notifyAll(); }
    }

    private boolean portInUse(int port, String self) {
        for (Map.Entry<String, Integer> e : IN_USE.entrySet()) if (e.getValue() == port && !e.getKey().equals(self)) return true;
        return false;
    }

    /** llama-server's own view: /slots (is_processing), else /health 503 */
    private static boolean serverBusy(int port) {
        String base = "http://127.0.0.1:" + port;
        String[] s = quickGet(base + "/slots");
        int sc = Integer.parseInt(s[0]);
        if (sc == 200 && ModelGate.busy(sc, s[1], 0)) return true;
        if (sc == 200) return false;
        return ModelGate.busy(sc, s[1], Integer.parseInt(quickGet(base + "/health")[0]));
    }

    /** GET with short timeouts: {code, body}; code "0" when nothing answered */
    private static String[] quickGet(String url) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(400); c.setReadTimeout(800);
            int code = c.getResponseCode();
            InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
            StringBuilder sb = new StringBuilder();
            if (is != null) { Reader rd = new InputStreamReader(is, "UTF-8"); char[] b = new char[4096]; int n; while ((n = rd.read(b)) > 0 && sb.length() < 65536) sb.append(b, 0, n); rd.close(); }
            return new String[] { String.valueOf(code), sb.toString() };
        } catch (Throwable t) { return new String[] { "0", "" }; }
        finally { if (c != null) try { c.disconnect(); } catch (Throwable ignored) { } }
    }

    private void gateState(String app, String id, int port, String st) {
        try { put(this, app, id, "running", "http", "", 0, "", 0, new JSONObject().put("port", port).put("state", st).put("role", ModelGate.role(port))); }
        catch (Throwable ignored) { }
    }

    private static int gateNote(String app, String id) { return 7500 + ((app + ":" + id).hashCode() & 0x3ff); }

    /** the question on the phone: Allow (send now, beside Chat's work) or Deny */
    private void ask(String who, String id, int port) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel("core_gate", "Meridian Core: shared model", NotificationManager.IMPORTANCE_HIGH));
            boolean paused = PAUSED.contains(port);
            String text = paused
                ? "Chat's " + ModelGate.role(port) + " is paused while you play" + (watchPkg.length() > 0 ? " (" + watchPkg + ")" : "") + ". " + label(who) + "'s request goes as soon as the game closes, or now if you resume the models."
                : label(who) + " wants Chat's " + ModelGate.role(port) + " (" + port + "). Chat is using it now. It goes on its own when the model is free.";
            Notification n = new Notification.Builder(this, "core_gate").setSmallIcon(app.meridian.core.R.drawable.ic_stat_meridian)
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
    /* Each PendingIntent gets its own request code. Codes from hashCode() could be shared by two jobs, and FLAG_UPDATE_CURRENT
       would then move one job's extras onto the other's button or Termux result. The start is random, so codes still held by
       Android from before a restart are not met again. */
    private static final java.util.concurrent.atomic.AtomicInteger REQ = new java.util.concurrent.atomic.AtomicInteger(new SecureRandom().nextInt());
    private PendingIntent gatePi(String app, String id, String answer) {
        Intent i = new Intent(this, GateAction.class).putExtra("app", app).putExtra("id", id).putExtra("answer", answer);
        return PendingIntent.getBroadcast(this, REQ.getAndIncrement(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    /** GateAction's way in (Core's own notification only: not a WorkService kind, so no app can allow its own job) */
    static void answer(String app, String id, boolean allow) { WorkService s = self; if (s != null) s.gateAnswer(app, id, allow); }

    /* ---------------------------------------------------------------- tlm.phone: the suite's one telemetry reader (2.6.58) */
    /* An app that shows live readings asks with kind "phone" (on) and renews every 10 s; each ask is a lease of 30 s. While a lease
       is alive Core reads Android's thermal service and /proc/meminfo every 2 s through its own helper and publishes tlm.phone,
       so Chat and Gaming show the same numbers and only Core touches the sensors. */
    static final Map<String, Long> PHONE_LEASE = new ConcurrentHashMap<String, Long>();
    private HandlerThread phoneThread; private Handler phoneH;
    private static boolean phoneOn() { long now = System.currentTimeMillis(); for (Long t : PHONE_LEASE.values()) if (t > now) return true; return false; }
    /* ---------------------------------------------------------------- task leases (3.0.00)
       Only Core works in the background. An app with a long task (Parallel's Auto feed, a diagnosis) asks for a lease; Core
       attaches to the app's Lease service with BIND_IMPORTANT, so Android keeps the app alive and does not freeze it while
       Core (in the foreground) needs it. The notification says which app works and on what. A lease lasts three minutes
       unless the app renews it, so an app that stopped or crashed never keeps a lease. */
    private static final java.util.concurrent.ConcurrentHashMap<String, Object[]> TASKS = new java.util.concurrent.ConcurrentHashMap<>();   // app: { until, why, connection }
    private final Handler leaseH = new Handler(android.os.Looper.getMainLooper());
    private void taskLease(String app, boolean on, String why) {
        String pkg = com.meridian.core.data.PortRules.pkgOf(app);
        if (pkg == null || "core".equals(app)) return;
        if (!on) { dropLease(app); return; }
        Object[] t = TASKS.get(app);
        if (t == null) {
            android.content.ServiceConnection c = new android.content.ServiceConnection() {
                public void onServiceConnected(android.content.ComponentName n, IBinder b) { }
                public void onServiceDisconnected(android.content.ComponentName n) { }
            };
            boolean bound = false;
            try { bound = bindService(new Intent().setClassName(pkg, "com.meridian.port.Lease"), c, Context.BIND_AUTO_CREATE | Context.BIND_IMPORTANT); } catch (Throwable ignored) { }
            if (!bound) { try { unbindService(c); } catch (Throwable ignored) { } Log.w("MeridianWork", "lease: could not attach to " + pkg); return; }
            t = new Object[] { 0L, "", c };
            TASKS.put(app, t);
        }
        t[0] = System.currentTimeMillis() + 180000L;
        t[1] = why == null ? "" : why;
        leaseH.removeCallbacks(leaseTick);
        leaseH.postDelayed(leaseTick, 30000);
    }
    private void dropLease(String app) {
        Object[] t = TASKS.remove(app);
        if (t != null) try { unbindService((android.content.ServiceConnection) t[2]); } catch (Throwable ignored) { }
    }
    private String leaseText() {
        StringBuilder b = new StringBuilder();
        for (java.util.Map.Entry<String, Object[]> e : TASKS.entrySet()) {
            String a = e.getKey(), w = String.valueOf(e.getValue()[1]);
            if (b.length() > 0) b.append(" · ");
            b.append(Character.toUpperCase(a.charAt(0))).append(a.substring(1)).append(w.length() > 0 ? ": " + w : " keeps working");
        }
        return b.toString();
    }
    private final Runnable leaseTick = new Runnable() { public void run() {
        long now = System.currentTimeMillis();
        for (java.util.Map.Entry<String, Object[]> e : TASKS.entrySet()) if ((Long) e.getValue()[0] < now) dropLease(e.getKey());
        if (!TASKS.isEmpty()) leaseH.postDelayed(this, 30000);
        done();
    } };

    private void phoneLease(String app, boolean on) {
        if (app.length() == 0) app = "app";
        if (on) PHONE_LEASE.put(app, System.currentTimeMillis() + 30000L); else PHONE_LEASE.remove(app);
        if (phoneOn() && phoneH == null) {
            phoneThread = new HandlerThread("core-phone"); phoneThread.start();
            phoneH = new Handler(phoneThread.getLooper()); phoneH.post(phoneTick);
        }
    }
    private static final String PHONE_CMD = "dumpsys thermalservice 2>/dev/null | sed -n '/Current temperatures from HAL/,/Current cooling devices/p'; "
        + "echo MEM; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo; echo NETDEV; cat /proc/net/dev";
    private final Runnable phoneTick = new Runnable() { public void run() {
        Handler h = phoneH; if (h == null) return;
        if (!phoneOn()) { phoneH = null; if (phoneThread != null) phoneThread.quitSafely(); phoneThread = null; PHONE_LEASE.clear(); done(); return; }
        try {
            Elev.Result r = Elev.run(WorkService.this, PHONE_CMD);
            String json = PhoneTlm.json(r.out == null ? "" : r.out, System.currentTimeMillis());
            if (json != null) FamilyDataProvider.publish(WorkService.this, "tlm.phone", json);
        } catch (Throwable ignored) { }
        h.postDelayed(this, 2000);
    } };

    /* ---------------------------------------------------------------- shell through Core's elevation helper */
    private void shell(final String app, final String id, final String cmd) {
        begin(app, id, label(app) + " command");
        put(this, app, id, "running", "shell", "", 0, "", 0);
        POOL.execute(new Runnable() { public void run() {
            long t0 = System.currentTimeMillis();
            Elev.Result r = Elev.run(WorkService.this, cmd);
            put(WorkService.this, app, id, r.ok ? "done" : "error", "shell", r.out, r.code, r.err, System.currentTimeMillis() - t0);
            end(app, id);
        } });
    }

    /* ---------------------------------------------------------------- 3.0.37 the Framework: Core starts model servers */
    private static final Map<Integer, Long> WAKING = new ConcurrentHashMap<Integer, Long>();
    /** a "wake" job: start one server (a port, or a job's first port Core may start); the script's output is the result */
    private void wake(String app, String id, String jobOrPort) {
        String eng = FamilyDataProvider.portData(this, "prm.engine", null);
        int port = Residency.portOf(jobOrPort, eng);
        if (port == 0) { begin(app, id, label(app) + " model start"); fail(app, id, "Core does not start \"" + jobOrPort + "\": it is no model server Core may start (Chat › Tweaks › Framework)."); return; }
        termux(app, id, Residency.wakeScript(port, eng));
    }
    /** starts one server once (a second job for it waits for the same start) and waits until it answers; false when it did
     *  not (nothing to start it with, no memory: it stays down; or the wait ran out or the job was cancelled) */
    private boolean wakeWait(String app, String id, int port, String eng, java.util.List<String> tried) {
        long t0 = System.currentTimeMillis();
        Long since = WAKING.get(port);
        if (since == null || t0 - since > Residency.WAKE_MS) {
            WAKING.put(port, t0);
            termuxAllowed();
            String e = runTermux(Residency.wakeScript(port, eng), null);
            if (e != null) { WAKING.remove(port); tried.add(port + " not started: " + e); return false; }
        }
        Gate g = new Gate(port); String key = app + ":" + id; GATES.put(key, g);
        try {
            boolean seen = false;
            while (System.currentTimeMillis() - t0 < Residency.WAKE_MS && !g.cancelled) {
                try { Thread.sleep(1500); } catch (InterruptedException ie) { break; }
                ModelGate.Health h = PROBE.look(port);
                if (h == ModelGate.Health.UP || h == ModelGate.Health.BUSY) { tried.add(port + " started by Core"); return true; }
                if (h == ModelGate.Health.LOADING) seen = true;
                /* never came up at all: no start script, no memory or a model that failed; the job goes on without it */
                if (!seen && System.currentTimeMillis() - t0 > 45_000L) { tried.add(port + " did not start (Chat › Tweaks › Framework)"); return false; }
            }
            tried.add(port + (g.cancelled ? " start left: the job was cancelled" : " still loading after " + (Residency.WAKE_MS / 1000) + " s"));
            return false;
        } finally { GATES.remove(key); WAKING.remove(port); }
    }

    /* ---------------------------------------------------------------- Termux jobs; TermuxDone writes the result */
    private void termux(final String app, final String id, final String script) {
        begin(app, id, label(app) + " job in Termux");
        put(this, app, id, "running", "termux", "", 0, "", 0);
        POOL.execute(new Runnable() { public void run() { termuxAllowed(); termuxStart(app, id, script); } });
    }

    private void termuxStart(String app, String id, String script) {
        try {
            Intent done = new Intent(this, TermuxDone.class).putExtra("app", app).putExtra("id", id);
            PendingIntent pi = PendingIntent.getBroadcast(this, REQ.getAndIncrement(), done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            Intent run = new Intent("com.termux.RUN_COMMAND").setClassName("com.termux", "com.termux.app.RunCommandService")
                .putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
                .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[] { "-c", script })
                .putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
                .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
                .putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pi);
            startService(run);
        } catch (Throwable t) {
            fail(app, id, "Termux did not take the job (" + t.getMessage() + "). Allow Meridian Core to run Termux commands in Android settings.");
        }
    }

    private static final Map<String, Integer> PIDS = new ConcurrentHashMap<String, Integer>();
    private static final int CAP = 40000;
    /* $1 = the script, $2 = the token. The inner sh prints its pid, then becomes bash (same pid), so cancel can stop it. */
    private static final String WRAP = "{ printf '%s\\n' \"$2\"; { sh -c 'printf \"pid %s\\n\" $$; exec env DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true bash -c \"$1\"' meridian \"$1\"; } 2>&1; printf '\\nexit %s\\n' $?; } | /system/bin/toybox nc 127.0.0.1 ";

    private void termuxStream(final String app, final String id, final String script) {
        begin(app, id, label(app) + " job in Termux");
        put(this, app, id, "running", "termux", "", 0, "", 0);
        final String key = app + ":" + id;
        POOL.execute(new Runnable() { public void run() {
            final ServerSocket ss;
            final String token;
            try {
                ss = new ServerSocket(0, 2, InetAddress.getByName("127.0.0.1"));
                ss.setSoTimeout(30000);
                byte[] b = new byte[16]; new SecureRandom().nextBytes(b);
                StringBuilder t = new StringBuilder(); for (byte x : b) t.append(String.format("%02x", x)); token = t.toString();
                termuxAllowed();
                String err = runTermux(WRAP + ss.getLocalPort(), new String[] { "meridian", script, token });
                if (err != null) { try { ss.close(); } catch (Throwable ignored) { } fail(app, id, err); return; }
            } catch (Throwable t) { fail(app, id, "Core could not open the job's channel (" + t.getMessage() + ")."); return; }
            long t0 = System.currentTimeMillis();
            StringBuilder sb = new StringBuilder();
            int code = -1; String err = "";
            boolean hadPid = false;
            Socket so = null;
            try {
                BufferedReader rd = null;
                for (int i = 0; i < 3 && rd == null; i++) {   // only the job's own connection counts
                    so = ss.accept(); so.setSoTimeout(0);
                    BufferedReader r = new BufferedReader(new InputStreamReader(so.getInputStream(), "UTF-8"));
                    if (token.equals(r.readLine())) rd = r; else { try { so.close(); } catch (Throwable ignored) { } so = null; }
                }
                if (rd == null) throw new java.io.IOException("wrong token");
                String first = rd.readLine();
                if (first != null && first.startsWith("pid ")) { try { PIDS.put(key, Integer.parseInt(first.substring(4).trim())); hadPid = true; } catch (Throwable ignored) { } }
                else if (first != null) sb.append(first).append('\n');
                char[] buf = new char[8192]; int n; long last = 0;
                while ((n = rd.read(buf)) > 0) {
                    sb.append(buf, 0, n);
                    if (sb.length() > CAP * 2) sb.delete(0, sb.length() - CAP);
                    long now = System.currentTimeMillis();
                    if (now - last > 250) { last = now; put(WorkService.this, app, id, "running", "termux", tail(sb), 0, "", now - t0); }
                }
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("\nexit (\\d+)\\s*$").matcher(sb);
                if (m.find()) code = Integer.parseInt(m.group(1));
            } catch (java.net.SocketTimeoutException t) {
                err = "Termux did not start the job. Open Termux once, then try again.";
            } catch (Throwable t) { err = t.getClass().getSimpleName() + ": " + t.getMessage(); }
            finally { try { if (so != null) so.close(); } catch (Throwable ignored) { } try { ss.close(); } catch (Throwable ignored) { } }
            boolean cancelled = hadPid && !PIDS.containsKey(key);
            PIDS.remove(key);
            put(WorkService.this, app, id, err.length() > 0 ? "error" : cancelled ? "cancelled" : "done", "termux", tail(sb), code, err, System.currentTimeMillis() - t0);
            end(app, id);
        } });
    }

    /** Termux's run permission for Core: granted through Core's own helper when missing (worker thread only) */
    private void termuxAllowed() {
        if (checkSelfPermission("com.termux.permission.RUN_COMMAND") == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        Elev.run(this, "pm grant " + getPackageName() + " com.termux.permission.RUN_COMMAND");
    }

    private static String tail(StringBuilder sb) { return sb.length() <= CAP ? sb.toString() : "[earlier output trimmed]\n" + sb.substring(sb.length() - CAP); }

    private void fail(String app, String id, String err) { put(this, app, id, "error", "termux", "", 0, err, 0); end(app, id); }

    /** RUN_COMMAND in the background with no answer; null when Termux took it */
    private String runTermux(String script, String[] extra) {
        try {
            String[] args = new String[2 + (extra == null ? 0 : extra.length)];
            args[0] = "-c"; args[1] = script;
            if (extra != null) System.arraycopy(extra, 0, args, 2, extra.length);
            startService(new Intent("com.termux.RUN_COMMAND").setClassName("com.termux", "com.termux.app.RunCommandService")
                .putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
                .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", args)
                .putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
                .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true));
            return null;
        } catch (Throwable t) { return "Termux did not take the job (" + t.getMessage() + "). Allow Meridian Core to run Termux commands in Android settings."; }
    }

    static void termuxEnded(Context c, String app, String id) {
        RUNNING.remove(app + ":" + id);
        if (self != null) self.done();
    }

    private static String label(String app) { return app.length() == 0 ? "Family" : Character.toUpperCase(app.charAt(0)) + app.substring(1); }

    /* ---------------------------------------------------------------- Gaming's game profiles */
    private void setWatch(boolean on) {
        watchOn = on;
        watchState(on, "");
        if (!on) {
            if (watch != null) { watch.removeCallbacksAndMessages(null); final String pkg = watchPkg; watch.post(new Runnable() { public void run() { leave(pkg); } }); watchThread.quitSafely(); }
            watch = null; watchThread = null; watchPkg = "";
            return;
        }
        if (watch != null) return;
        watchThread = new HandlerThread("core-watch"); watchThread.start();
        watch = new Handler(watchThread.getLooper());
        watch.post(new Runnable() { public void run() {
            Elev.run(WorkService.this, "appops set " + getPackageName() + " GET_USAGE_STATS allow");   // Core reads which app is in front
        } });
        watch.post(tick);
    }

    private final Runnable tick = new Runnable() { public void run() {
        Handler h = watch;
        if (h == null) return;
        try {
            String fg = front();
            if (fg != null && !fg.equals(watchPkg) && !fg.equals(getPackageName())) {
                JSONObject next = profile(fg);
                if (watchPkg.length() > 0) leave(watchPkg);
                watchPkg = "";
                if (next != null) { enter(fg, next); watchPkg = fg; }
            }
            guardCheck();
        } catch (Throwable ignored) { }
        h.postDelayed(this, 5000);
    } };

    /* ---------------------------------------------------------------- Gaming's helper (GamePosture) */
    private volatile String recFile = "";
    private volatile double guardC = 0;
    private volatile boolean guarded = false, modelsMoved = false;

    /** the battery guard: past the owner's temperature, the screen is capped at 60 Hz until the game closes (once per session) */
    private void guardCheck() {
        if (watchPkg.length() == 0 || guardC <= 0 || guarded) return;
        Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        int t = b == null ? -1 : b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1);
        if (t <= 0 || t / 10.0 < guardC) return;
        guarded = true;
        Elev.run(this, GamePosture.guardCmd(recFile, t / 10.0));
        put(this, "gaming", "watch-" + System.currentTimeMillis(), "done", "watch", "Battery guard: " + (t / 10.0) + " °C, screen capped at 60 Hz", 0, "", 0);
    }

    /** the models continue on their own cores (the owner's "resume now", or the game left) */
    private void resumeModels() {
        if (modelsMoved) runTermux(GamePosture.termuxLeave(), null);
        modelsMoved = false;
        PAUSED.clear();
        wakeGates();
    }

    private static GamePosture posture(String pkg, JSONObject p) {
        GamePosture g = new GamePosture();
        JSONObject h = p.optJSONObject("helper");
        g.pkg = pkg;
        if (h == null) return g;
        g.dnd = h.optString("dnd", ""); g.models = h.optString("models", "keep"); g.effMask = h.optString("effMask", ""); g.key = h.optString("key", "");
        g.gameMode = h.optInt("gameMode", 0); g.fps = h.optInt("fps", 0); g.refresh = h.optInt("refresh", 0);
        g.downscale = h.optDouble("downscale", 0); g.guard = h.optDouble("guard", 0); g.record = h.optBoolean("record", false);
        return g;
    }

    private String front() {
        UsageStatsManager u = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        UsageEvents ev = u.queryEvents(now - 15000, now);
        UsageEvents.Event e = new UsageEvents.Event();
        String last = null;
        while (ev.hasNextEvent()) { ev.getNextEvent(e); if (e.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED) last = e.getPackageName(); }
        return last;
    }

    private JSONObject profile(String pkg) {
        try {
            JSONArray a = new JSONArray(String.valueOf(FamilyDataProvider.portData(this, "prm.games", null)));   /* Gaming's prm.games port */
            for (int i = 0; i < a.length(); i++) { JSONObject p = a.optJSONObject(i); if (p != null && pkg.equals(p.optString("pkg"))) return p; }
        } catch (Throwable ignored) { }
        return null;
    }

    /** saves the settings a profile changes, then applies the profile (one elevated command) */
    private void enter(String pkg, JSONObject p) {
        /* 3.0.00: the owner's settings are saved once and never overwritten before they are put back: after a Core restart in
           the middle of a game, the values on the phone are the game's, not the owner's. A leftover of another game is put back first. */
        String old = FamilyDataProvider.read(this, "core", "watch.prev");
        if (old != null && old.length() > 0 && !old.startsWith(pkg + "\n")) { leave(old.substring(0, Math.max(0, old.indexOf('\n')))); old = ""; }
        GamePosture g = posture(pkg, p);
        if (old == null || !old.startsWith(pkg + "\n")) {
            Elev.Result was = Elev.run(this, "settings get system screen_brightness; settings get system screen_brightness_mode; settings get system accelerometer_rotation; settings get system screen_off_timeout; settings get global zen_mode");
            Elev.Result more = Elev.run(this, GamePosture.SAVE);
            String gm = g.mode() > 0 ? "1" : "0";
            /* Core's own: what leave() restores. Line 2: the profile's five values; line 3: refresh peak, refresh min, zen; line 4: game mode set */
            FamilyDataProvider.write(this, "core", "watch.prev", pkg + "\n" + (was.out == null ? "" : was.out.trim().replaceAll("\\s+", " "))
                + "\n" + (more.out == null ? "" : more.out.trim().replaceAll("\\s+", " ")) + "\n" + gm);
        }
        watchState(watchOn, pkg);
        StringBuilder s = new StringBuilder();
        JSONArray kill = p.optJSONArray("kill");
        for (int i = 0; kill != null && i < kill.length(); i++) { String k = kill.optString(i).replaceAll("[^A-Za-z0-9_.]", ""); if (k.length() > 0) s.append("am force-stop ").append(k).append("; "); }
        if (p.has("brightness")) s.append("settings put system screen_brightness_mode ").append(p.optBoolean("autoBright", false) ? 1 : 0).append("; settings put system screen_brightness ").append(Math.max(1, Math.min(255, p.optInt("brightness", 180)))).append("; ");
        if (p.has("rotate")) s.append("settings put system accelerometer_rotation ").append(p.optBoolean("rotate", false) ? 1 : 0).append("; ");   /* only what the profile names */
        if (p.has("timeout")) s.append("settings put system screen_off_timeout ").append(Math.max(10000, p.optInt("timeout", 300000))).append("; ");
        if (p.optBoolean("dnd", false)) s.append("cmd notification set_dnd priority; ");
        s.append("true");   // only what the profile sets: the owner controls performance
        Elev.Result r = Elev.run(this, s.toString());
        /* the helper's posture, chosen by the owner in Gaming (L2): Game Mode, FPS cap, resolution, refresh, DND mode */
        Elev.Result r2 = Elev.run(this, g.applyCmd());
        /* Chat's models: moved to the efficiency cores and/or stopped, in Termux (their own user); jobs to a stopped model wait */
        String tx = g.termuxEnter();
        if (tx.length() > 0) {
            for (int port : g.pausePorts()) if (!"0".equals(quickGet("http://127.0.0.1:" + port + "/health")[0])) PAUSED.add(port);
            modelsMoved = true;
            runTermux(tx, null);
        }
        guardC = g.guard; guarded = false; recFile = "";
        JSONArray kl = p.optJSONArray("kill"); String[] ks = new String[kl == null ? 0 : kl.length()];
        for (int i = 0; i < ks.length; i++) ks[i] = kl.optString(i);
        String rs = g.recorderStart(System.currentTimeMillis() / 1000, ks);
        if (rs.length() > 0) { Elev.Result rr = Elev.run(this, rs); String f = rr.out == null ? "" : rr.out.trim(); if (f.startsWith(GamePosture.REC_DIR + "/")) recFile = f; }
        put(this, "gaming", "watch-" + System.currentTimeMillis(), r.ok && r2.ok ? "done" : "error", "watch", "Profile applied: " + pkg + (recFile.length() > 0 ? " · recording " + recFile : ""), r.ok ? r2.code : r.code, r.ok ? r2.err : r.err, 0);
    }

    /** puts back what enter() saved */
    private void leave(String pkg) {
        String prev = FamilyDataProvider.read(this, "core", "watch.prev");
        if (prev == null || !prev.startsWith(pkg + "\n")) return;
        String[] lines = prev.substring(pkg.length() + 1).split("\n");
        String[] v = lines[0].trim().split("\\s+");
        if (v.length < 5) return;
        /* zen_mode back as it was: 0 off, 1 priority only, 2 total silence, 3 alarms only (2.x put 2 and 3 back as priority) */
        String s = "settings put system screen_brightness " + num(v[0], "128") + "; settings put system screen_brightness_mode " + num(v[1], "1")
            + "; settings put system accelerometer_rotation " + num(v[2], "1") + "; settings put system screen_off_timeout " + num(v[3], "60000")
            + "; cmd notification set_dnd " + GamePosture.zenArg(v[4]) + "; "
            + (lines.length >= 3 ? GamePosture.restoreCmd(pkg, lines[1].trim().split("\\s+"), "1".equals(lines[2].trim()), false) + "; " : "")
            + GamePosture.RECORDER_STOP;
        Elev.Result r = Elev.run(this, s);
        resumeModels();
        guardC = 0; guarded = false; recFile = "";
        FamilyDataProvider.write(this, "core", "watch.prev", "");
        watchState(watchOn, "");
        put(this, "gaming", "watch-" + System.currentTimeMillis(), r.ok ? "done" : "error", "watch", "Profile undone: " + pkg, r.code, r.err, 0);
    }

    private static String num(String s, String d) { return s != null && s.matches("-?\\d+") ? s : d; }
}
