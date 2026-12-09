package com.meridian.core.peer;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;

import com.meridian.core.data.FamilyDataProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.function.BooleanSupplier;

import meridian.peer.mesh.PeerModelTaskPolicy;
import meridian.peer.mesh.PeerModelTasks;

/**
 * The peer mesh in Core. Two opt-ins, both off by default: the mesh itself (no peer traffic until the owner turns it on and
 * Android grants NEARBY_WIFI_DEVICES), and model failover to the paired Core (pairing alone never offloads a model). The
 * paired Core answers mesh.ping and model.task.start/poll/cancel; this Core's WorkService asks failover() when its own
 * model did not answer. Core's page uses peer.* (status, enable, inference, approve, revoke, ping). The old Core's
 * CoreRuntime peer part and WorkService.remoteModelFallback.
 */
public final class PeerApi {
    private PeerApi() { }

    static final String PREFS = "peer-mesh";
    private static volatile PeerMesh mesh;
    private static volatile PeerModelTasks tasks;
    private static volatile Context app;

    public static synchronized void install(Context c) {
        app = c.getApplicationContext() != null ? c.getApplicationContext() : c;   /* null inside Application.attachBaseContext: then c is the Application */
        if (tasks != null) tasks.close();
        if (mesh != null) mesh.close();
        tasks = new PeerModelTasks(() -> FamilyDataProvider.portData(app, "prm.engine", null));
        final PeerMesh m = new PeerMesh(app);
        m.setRequestHandler((method, payload) -> {
            switch (method) {
                case "mesh.ping": return new JSONObject().put("ok", true).put("identity", m.localFingerprint()).put("leader", m.leaderId()).put("time", System.currentTimeMillis());
                case "model.task.start": return tasks.start(payload);
                case "model.task.poll": return tasks.poll(payload);
                case "model.task.cancel": return tasks.cancel(payload);
                default: throw new IllegalArgumentException("Unsupported peer RPC method");
            }
        });
        mesh = m;
        if (prefs().getBoolean("enabled", false) && permitted()) m.start();
        FamilyDataProvider.extend("peer.", (ctx, method, x, caller) -> handle(method, x, caller));
    }

    static SharedPreferences prefs() { return app.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static boolean permitted() { return Build.VERSION.SDK_INT < 33 || app.checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES) == PackageManager.PERMISSION_GRANTED; }

    public static boolean enabled() { return app != null && prefs().getBoolean("enabled", false) && permitted(); }
    /** the mesh: on only with Android's permission; off also ends model failover */
    public static void enable(boolean on) {
        if (on && !permitted()) { prefs().edit().putBoolean("enabled", false).putBoolean("premium-inference", false).apply(); mesh.stop(); return; }
        prefs().edit().putBoolean("enabled", on).putBoolean("premium-inference", on && prefs().getBoolean("premium-inference", false)).apply();
        if (on) mesh.start(); else mesh.stop();
    }
    public static boolean inference() { return app != null && prefs().getBoolean("premium-inference", false) && enabled(); }
    public static void inference(boolean on) { prefs().edit().putBoolean("premium-inference", on && enabled()).apply(); }

    /**
     * This phone's model did not answer: the same chat completion on the paired Core's model, when the owner allowed it and
     * the request is one that may go (PeerModelTaskPolicy). null when it may not; else {state, code, text, error}.
     * cancelled: the job was cancelled here (the remote task is cancelled too).
     */
    public static JSONObject failover(String body, String headers, String url, BooleanSupplier cancelled) throws Exception {
        PeerMesh m = mesh;
        if (m == null || !inference() || !PeerModelTaskPolicy.eligible(url, body, headers)) return null;
        JSONObject started = m.request("model.task.start", new JSONObject().put("body", body), 3000L);
        String taskId = started.optString("taskId", "");
        if (taskId.isEmpty()) throw new IllegalStateException("Paired Core did not return task id");
        JSONObject id = new JSONObject().put("taskId", taskId);
        long deadline = System.currentTimeMillis() + 12 * 60 * 1000L;
        while (System.currentTimeMillis() < deadline) {
            if (cancelled.getAsBoolean()) { cancel(m, id); throw new InterruptedException("Cancelled"); }
            JSONObject result;
            try { result = m.request("model.task.poll", id, 4000L); }
            catch (Exception pollFailure) { cancel(m, id); throw pollFailure; }
            String state = result.optString("state", "unknown");
            if ("done".equals(state) || "error".equals(state) || "cancelled".equals(state) || "unknown".equals(state)) return result;
            try { Thread.sleep(750); } catch (InterruptedException e) { Thread.currentThread().interrupt(); cancel(m, id); throw e; }
        }
        cancel(m, id);
        throw new java.net.SocketTimeoutException("Remote inference timed out after 12 minutes");
    }
    private static void cancel(PeerMesh m, JSONObject id) { try { m.request("model.task.cancel", id, 3000L); } catch (Throwable ignored) { } }

    /** Core's page: peer.status, peer.enable {on}, peer.inference {on}, peer.approve {fingerprint}, peer.revoke {fingerprint}, peer.ping */
    static Bundle handle(String method, Bundle x, String caller) {
        JSONObject r;
        try {
            if (!"core".equals(caller)) throw new IllegalArgumentException("the peer mesh is Core's own setting");
            JSONObject in = new JSONObject(x == null || x.getString("v") == null ? "{}" : x.getString("v"));
            PeerMesh m = mesh;
            switch (method) {
                case "peer.enable": enable(in.optBoolean("on")); break;
                case "peer.inference": inference(in.optBoolean("on")); break;
                case "peer.approve": m.approveFingerprint(in.optString("fingerprint")); break;
                case "peer.revoke": m.revokeFingerprint(in.optString("fingerprint")); break;
                case "peer.ping": r = m.request("mesh.ping", new JSONObject(), 3000L); r.put("ok", true); Bundle o = new Bundle(); o.putString("v", r.toString()); return o;
                case "peer.status": break;
                default: throw new IllegalArgumentException("unknown peer method " + method);
            }
            String fp; try { fp = m.localFingerprint(); } catch (Exception e) { fp = "identity unavailable"; }
            r = new JSONObject().put("ok", true).put("enabled", enabled()).put("permitted", permitted()).put("inference", inference())
                .put("status", m.status()).put("peer", m.peerId()).put("leader", m.leaderId()).put("fingerprint", fp)
                .put("approved", new JSONArray(m.approvedFingerprints()));
        } catch (Throwable t) {
            r = new JSONObject();
            try { r.put("ok", false).put("why", String.valueOf(t.getMessage())); } catch (Throwable ignored) { }
        }
        Bundle out = new Bundle(); out.putString("v", r.toString());
        return out;
    }
}
