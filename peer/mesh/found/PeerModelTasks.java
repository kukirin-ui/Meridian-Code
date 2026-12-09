// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/peer/PeerModelTasks.java, whole file (lines 1-138)
// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.peer;

import android.content.Context;
import com.meridian.core.data.FamilyDataProvider;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Bounded, cancellable remote inference jobs hosted by the paired Core. */
public final class PeerModelTasks implements AutoCloseable {
    public static final int MAX_REQUEST_BYTES = 48 * 1024;
    public static final int MAX_RESULT_BYTES = 20 * 1024;
    private final Context context;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(1, 1, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(4), new ThreadPoolExecutor.AbortPolicy());
    private final ConcurrentHashMap<String, Task> tasks = new ConcurrentHashMap<>();
    private static final long TTL_MS = 15 * 60 * 1000L;
    private static final class Task {
        volatile String state = "queued", text = "", error = "";
        volatile int code;
        volatile long created = System.currentTimeMillis(), finished;
        volatile HttpURLConnection connection;
    }
    public PeerModelTasks(Context c) { context = c.getApplicationContext(); }

    public JSONObject start(JSONObject payload) throws Exception {
        String body = payload == null ? "" : payload.optString("body", "");
        if (body.isEmpty() || body.getBytes("UTF-8").length > MAX_REQUEST_BYTES) throw new IllegalArgumentException("Model request missing or exceeds 48 KiB");
        // Reject malformed JSON before queueing; the remote endpoint is only chat completions.
        JSONObject request = new JSONObject(body);
        if (!request.has("messages") || request.optBoolean("stream", false)) throw new IllegalArgumentException("Only non-streaming chat completion tasks are supported");
        Endpoint endpoints = endpoints();
        String id = UUID.randomUUID().toString();
        Task task = new Task();
        tasks.put(id, task);
        prune();
        try { workers.execute(() -> execute(task, endpoints, request.toString())); }
        catch (java.util.concurrent.RejectedExecutionException e) { tasks.remove(id); throw new IllegalStateException("Remote inference queue full"); }
        return new JSONObject().put("taskId", id).put("state", task.state);
    }
    public JSONObject poll(JSONObject payload) throws Exception {
        String id = payload == null ? "" : payload.optString("taskId", "");
        Task t = tasks.get(id);
        if (t == null) return new JSONObject().put("state", "unknown");
        return snapshot(id, t);
    }
    public JSONObject cancel(JSONObject payload) throws Exception {
        String id = payload == null ? "" : payload.optString("taskId", "");
        Task t = tasks.get(id);
        if (t == null) return new JSONObject().put("state", "unknown");
        if ("done".equals(t.state) || "error".equals(t.state) || "cancelled".equals(t.state)) return snapshot(id, t);
        t.state = "cancelled"; t.finished = System.currentTimeMillis();
        HttpURLConnection c = t.connection; if (c != null) c.disconnect();
        return snapshot(id, t);
    }
    private JSONObject snapshot(String id, Task t) throws Exception {
        return new JSONObject().put("taskId", id).put("state", t.state).put("text", t.text).put("code", t.code).put("error", t.error).put("elapsedMs", Math.max(0, (t.finished == 0 ? System.currentTimeMillis() : t.finished)-t.created));
    }
    private static final class Endpoint { final String completion, slots, health; Endpoint(String c, String s, String h) { completion=c; slots=s; health=h; } }
    private Endpoint endpoints() throws Exception {
        String data = FamilyDataProvider.portData(context, "prm.engine", null);
        if (data == null) throw new IllegalStateException("Chat model endpoint is not configured on this peer");
        JSONObject cfg = new JSONObject(data);
        String base = cfg.optString("url", "").trim();
        if (base.isEmpty()) throw new IllegalStateException("Chat model endpoint URL missing");
        URL u = new URL(base);
        if (!"http".equalsIgnoreCase(u.getProtocol()) || u.getUserInfo() != null || u.getQuery() != null || u.getRef() != null || !java.net.InetAddress.getByName(u.getHost()).isLoopbackAddress()) throw new IllegalStateException("Remote inference requires a clean loopback HTTP model endpoint");
        String path = u.getPath();
        if (path == null || path.isEmpty() || "/".equals(path)) path = "";
        else if ("/v1/".equals(path)) path = "/v1";
        if (!"".equals(path) && !"/v1".equals(path)) throw new IllegalStateException("Model endpoint path must be root or /v1");
        if (!path.endsWith("/v1")) path += "/v1";
        return new Endpoint(new URL("http", u.getHost(), u.getPort(), path + "/chat/completions").toString(), new URL("http", u.getHost(), u.getPort(), path.replaceAll("/v1$", "") + "/slots").toString(), new URL("http", u.getHost(), u.getPort(), path.replaceAll("/v1$", "") + "/health").toString());
    }
    private void execute(Task t, Endpoint endpoint, String body) {
        if ("cancelled".equals(t.state)) return;
        HttpURLConnection c = null;
        try {
            t.state = "waiting-model";
            awaitModelAvailable(t, endpoint);
            if ("cancelled".equals(t.state)) return;
            t.state = "running";
            c = (HttpURLConnection)new URL(endpoint.completion).openConnection(); t.connection = c;
            c.setConnectTimeout(5000); c.setReadTimeout(600000); c.setRequestMethod("POST"); c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("Accept", "application/json");
            byte[] bytes = body.getBytes("UTF-8"); c.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out = c.getOutputStream()) { out.write(bytes); }
            t.code = c.getResponseCode();
            InputStream in = t.code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                ByteArrayOutputStream buffer = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
                while ((n = in.read(b)) != -1) { if ("cancelled".equals(t.state)) throw new InterruptedException("cancelled"); if (buffer.size()+n > MAX_RESULT_BYTES) throw new IllegalStateException("Remote model response exceeds 20 KiB"); buffer.write(b,0,n); }
                in.close(); t.text = new String(buffer.toByteArray(), "UTF-8");
            }
            if (!"cancelled".equals(t.state)) t.state = t.code >= 200 && t.code < 300 ? "done" : "error";
            if (t.code >= 400) t.error = "Remote model HTTP " + t.code;
        } catch (InterruptedException e) { t.state = "cancelled"; Thread.currentThread().interrupt(); }
        catch (Exception e) { if (!"cancelled".equals(t.state)) { t.state="error"; t.error=e.getClass().getSimpleName()+": "+String.valueOf(e.getMessage()); } }
        finally { t.connection = null; if (c != null) c.disconnect(); t.finished=System.currentTimeMillis(); }
    }
    private void awaitModelAvailable(Task t, Endpoint endpoint) throws Exception {
        long deadline = System.currentTimeMillis() + 90_000L;
        while (System.currentTimeMillis() < deadline && !"cancelled".equals(t.state)) {
            HttpURLConnection slots = null, health = null;
            try {
                slots = (HttpURLConnection)new URL(endpoint.slots).openConnection(); slots.setConnectTimeout(1500); slots.setReadTimeout(1500); slots.setRequestMethod("GET");
                int code = slots.getResponseCode();
                if (code == 200) {
                    try (InputStream in = slots.getInputStream()) {
                        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] chunk = new byte[2048]; int n;
                        while ((n=in.read(chunk))!=-1) { if (b.size()+n > 32*1024) throw new IllegalStateException("/slots response too large"); b.write(chunk,0,n); }
                        String json = new String(b.toByteArray(), "UTF-8");
                        if (!PeerMeshProtocol.slotBusy(json)) return;   /* free (or a server that does not say): go */
                    }
                } else if (code == 501 || code == 404) {
                    health = (HttpURLConnection)new URL(endpoint.health).openConnection(); health.setConnectTimeout(1500); health.setReadTimeout(1500); health.setRequestMethod("GET");
                    int hc = health.getResponseCode(); if (hc != 503) return;
                } else if (code >= 400) return;
            } catch (java.net.ConnectException e) { throw e; }
            finally { if(slots!=null)slots.disconnect(); if(health!=null)health.disconnect(); }
            try { Thread.sleep(750L); } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw e; }
        }
        if ("cancelled".equals(t.state)) throw new InterruptedException("cancelled");
        throw new java.net.SocketTimeoutException("Model remained busy for 90 seconds");
    }
    private void prune() { long now=System.currentTimeMillis(); for (String id:tasks.keySet()) { Task t=tasks.get(id); if(t!=null && t.finished>0 && now-t.finished>TTL_MS) tasks.remove(id,t); } }
    @Override public void close() { for(Task t:tasks.values()){t.state="cancelled"; if(t.connection!=null)t.connection.disconnect();} workers.shutdownNow(); tasks.clear(); }
}
