// SPDX-License-Identifier: GPL-3.0-or-later
package com.meridian.core.elevation.net;

import java.net.InetSocketAddress;
import java.net.Socket;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.meridian.core.elevation.ElevationResult;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.util.concurrent.TimeUnit;

/** Client half of the loopback TCP protocol spoken with {@code ElevationServer}. */
public final class HelperClient implements AutoCloseable {
    private final Socket socket;
    private final DataInputStream in;
    private final DataOutputStream out;

    /** @param socketName the helper's loopback TCP port, as a decimal string */
    private int helperUid = -1;

    public HelperClient(@NonNull String socketName, @NonNull String token) throws IOException {
        int port;
        try {
            port = Integer.parseInt(socketName);
        } catch (NumberFormatException e) {
            throw new IOException("old helper address: " + socketName);
        }
        socket = new Socket();
        socket.connect(new InetSocketAddress("127.0.0.1", port), 3_000);
        socket.setTcpNoDelay(true);
        socket.setSoTimeout((int) TimeUnit.SECONDS.toMillis(65));
        in = new DataInputStream(socket.getInputStream());
        out = new DataOutputStream(socket.getOutputStream());
        try {
            Protocol.writeFrame(out, new JSONObject().put("token", token).put("v", Protocol.PROTOCOL_VERSION));
            JSONObject hello = Protocol.readFrame(in);
            if (!hello.optBoolean("ok", false)) {
                throw new IOException("helper rejected token: " + hello.optString("error"));
            }
            JSONObject who = hello.optJSONObject("payload");
            helperUid = who == null ? -1 : who.optInt("uid", -1);
        } catch (Exception e) {
            closeQuiet();
            if (e instanceof IOException) throw (IOException) e;
            throw new IOException(e);
        }
    }

    /** The uid the helper said it runs as when it accepted the token (-1 when it did not say). */
    public int uid() { return helperUid; }

    @NonNull
    public synchronized ElevationResult call(@NonNull String op, @Nullable JSONObject args) throws IOException {
        try {
            JSONObject req = args == null ? new JSONObject() : args;
            req.put("op", op);
            Protocol.writeFrame(out, req);
            JSONObject resp = Protocol.readFrame(in);
            return new ElevationResult(resp.optInt("exit", -1),
                    resp.optString("stdout", ""),
                    resp.optString("stderr", ""));
        } catch (org.json.JSONException e) {
            throw new IOException(e);
        }
    }

    @NonNull public ElevationResult runCommand(@NonNull String cmd) throws IOException {
        try { return call("run", new JSONObject().put("cmd", cmd)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    /** The helper's typed "read" of a file under /sys or /proc/sys (SysFile): no shell. */
    @NonNull public ElevationResult readSys(@NonNull String path) throws IOException {
        try { return call("read", new JSONObject().put("path", path)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    /** The helper's typed "write" of a value to a file under /sys or /proc/sys (SysFile): no shell. */
    @NonNull public ElevationResult writeSys(@NonNull String path, @NonNull String value) throws IOException {
        try { return call("write", new JSONObject().put("path", path).put("value", value)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    @NonNull public ElevationResult forceStop(@NonNull String pkg) throws IOException {
        try { return call("forceStop", new JSONObject().put("pkg", pkg)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    @NonNull public ElevationResult dumpsys(@NonNull String service, @Nullable String[] args) throws IOException {
        try {
            JSONObject o = new JSONObject().put("service", service);
            if (args != null) {
                JSONArray a = new JSONArray();
                for (String s : args) a.put(s);
                o.put("args", a);
            }
            return call("dumpsys", o);
        } catch (org.json.JSONException e) { throw new IOException(e); }
    }

    @NonNull public ElevationResult setGameMode(@NonNull String pkg, @NonNull String mode) throws IOException {
        try { return call("setGameMode", new JSONObject().put("pkg", pkg).put("mode", mode)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    @NonNull public ElevationResult settingsPut(@NonNull String ns, @NonNull String key, @NonNull String val) throws IOException {
        try { return call("settingsPut", new JSONObject().put("ns", ns).put("key", key).put("val", val)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    @NonNull public ElevationResult setPriority(@NonNull String pkg, @NonNull String level) throws IOException {
        try { return call("setPriority", new JSONObject().put("pkg", pkg).put("level", level)); }
        catch (org.json.JSONException e) { throw new IOException(e); }
    }

    @Override public void close() {
        try { call("shutdown", new JSONObject()); } catch (Exception ignored) { /* A failed shutdown must not skip closing the socket. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/net/Socket.html#close() */ }
        closeQuiet();
    }

    /** Drop the socket without asking the helper to exit. */
    public void abandon() {
        closeQuiet();
    }

    private void closeQuiet() {
        try { in.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        try { out.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
        try { socket.close(); } catch (Exception ignored) { /* A failure from close during cleanup must not discard the first exception. https://docs.oracle.com/javase/specs/jls/se17/html/jls-14.html#jls-14.20.2 */ }
    }
}
