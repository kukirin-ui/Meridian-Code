// found: clean-meridian@5cc46d7 apps/chat/build-java/com/meridian/chat/CloudGate.java, whole file (lines 1-203)
package com.meridian.chat;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Process;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 3.0.00: content://com.meridian.chat.cloud, the family's one way to an online model. Chat owns the API platforms: the
 * keys (Chat's SecretStore, Android Keystore) and the chosen provider and model (the "seat", set from Chat's page).
 * A family app sends messages and gets text back; no key ever leaves Chat.
 *
 *   call("seat")              {ok, provider, name, model, base, key, why}  what Chat would use now (no key, only whether one is saved)
 *   call("seat.set", json)    Chat's own page only: {provider, name, base, model, vpnOnly}
 *   call("chat", id, {json})  {messages, max_tokens?, temperature?, response_format?}  ->  {ok, text, code, err, ms, model, usage}
 *   call("cancel", id)        stops a running chat
 *   call("adopt", json)       {provider, base, model, key}: a key moved from an older app; kept only if Chat has none there
 *
 * Every call needs the family's signature permission FAMILY_RUN (checked here: call() is not covered by the manifest's
 * read and write permissions). OpenAI-compatible chat API only, the way Chat's own agent speaks to every provider.
 */
public final class CloudGate extends ContentProvider {
    static final String PERM = "com.meridian.permission.FAMILY_RUN";
    static final String PREFS = "meridian_cloud";
    static final int CONNECT_MS = 15000, READ_MS = 180000;
    /** 3.0.30: the owner switched the online models off for the whole family (local first, online is not a priority now).
     *  Every family app reaches an online model only through this gate, so this one line blocks them all; set it back to
     *  false to bring them back. Chat's own page asks seat() too and then shows no online model. */
    static final boolean ONLINE_OFF = true;
    static final String OFF_WHY = "Online models are switched off in Meridian for now (local models only).";
    private static final ConcurrentHashMap<String, HttpURLConnection> LIVE = new ConcurrentHashMap<String, HttpURLConnection>();

    @Override public boolean onCreate() { return true; }

    @Override
    public Bundle call(String method, String arg, Bundle extras) {
        Bundle out = new Bundle();
        Context c = getContext();
        if (c == null || c.checkCallingOrSelfPermission(PERM) != PackageManager.PERMISSION_GRANTED) { out.putString("json", err("Not a Meridian family app.")); return out; }
        try {
            if (ONLINE_OFF && ("seat".equals(method) || "chat".equals(method) || "adopt".equals(method))) out.putString("json", err(OFF_WHY));
            else if ("seat".equals(method)) out.putString("json", seat(c).toString());
            else if ("seat.set".equals(method)) out.putString("json", Binder.getCallingUid() == Process.myUid() ? setSeat(c, arg) : err("Only Chat sets its seat."));
            else if ("chat".equals(method)) out.putString("json", chat(c, arg, extras == null ? null : extras.getString("json")));
            else if ("cancel".equals(method)) { HttpURLConnection h = arg == null ? null : LIVE.remove(arg); if (h != null) h.disconnect(); out.putString("json", "{\"ok\":true}"); }
            else if ("adopt".equals(method)) out.putString("json", adopt(c, arg));
            else out.putString("json", err("Unknown call: " + method));
        } catch (Throwable t) { out.putString("json", err(String.valueOf(t.getMessage()))); }
        return out;
    }

    /* ---------------------------------------------------------------- the seat (provider and model, never the key) */
    static JSONObject stored(Context c) {
        try { return new JSONObject(c.getSharedPreferences(PREFS, 0).getString("seat", "{}")); } catch (Throwable t) { return new JSONObject(); }
    }

    static JSONObject seat(Context c) throws Exception {
        JSONObject s = stored(c), o = new JSONObject();
        String p = s.optString("provider", "");
        o.put("ok", p.length() > 0 && s.optString("base", "").startsWith("https://"));
        o.put("provider", p); o.put("name", s.optString("name", p)); o.put("model", s.optString("model", "")); o.put("base", s.optString("base", ""));
        o.put("key", p.length() > 0 && secret(c, "hasProviderKey", p) != null);
        if (!o.optBoolean("ok", false)) o.put("why", p.length() == 0 ? "Choose an online provider in Chat (Settings, Online)." : "Chat's online provider has no https address.");
        else if (!o.optBoolean("key", false)) { o.put("ok", false); o.put("why", "Save the " + o.optString("name", "") + " key in Chat (Settings, Online)."); }
        return o;
    }

    static String setSeat(Context c, String json) throws Exception {
        JSONObject in = new JSONObject(json == null ? "{}" : json), s = new JSONObject();
        String base = in.optString("base", "").trim().replaceAll("/+$", "");
        if (base.length() > 0 && !base.startsWith("https://")) base = "";   /* a local server is Chat's engine (prm.engine), not a cloud seat */
        s.put("provider", in.optString("provider", "")); s.put("name", in.optString("name", "")); s.put("base", base);
        s.put("model", in.optString("model", "")); s.put("vpnOnly", in.optBoolean("vpnOnly", false));
        c.getSharedPreferences(PREFS, 0).edit().putString("seat", s.toString()).apply();
        return "{\"ok\":true}";
    }

    /* ---------------------------------------------------------------- one request */
    static String chat(Context c, String id, String json) throws Exception {
        JSONObject s = stored(c), in = new JSONObject(json == null ? "{}" : json);
        String p = s.optString("provider", ""), base = s.optString("base", ""), model = s.optString("model", "");
        if (p.length() == 0 || !base.startsWith("https://")) return err("Choose an online provider in Chat (Settings, Online).");
        String key = secret(c, "getProviderKey", p);
        if (key == null || key.length() == 0) return err("Save the " + s.optString("name", p) + " key in Chat (Settings, Online).");
        if (s.optBoolean("vpnOnly", false) && !onVpn(c)) return err("Chat sends online requests only over a VPN, and none is on.");
        JSONArray msgs = in.optJSONArray("messages");
        if (msgs == null || msgs.length() == 0) return err("Nothing to send.");
        JSONObject body = new JSONObject();
        body.put("model", model); body.put("messages", msgs); body.put("stream", false);
        if (in.has("max_tokens")) body.put("max_tokens", in.optInt("max_tokens", 0));
        if (in.has("temperature")) body.put("temperature", in.optDouble("temperature", 0.2));
        if (in.optJSONObject("response_format") != null) body.put("response_format", in.optJSONObject("response_format"));
        /* 3.0.00: Chat's internet switch and the family's master switch (Settings › Internet, Meridian Core) */
        if (!com.meridian.port.Net.allowed(c, base)) return err("Offline: the internet is switched off in Meridian (Chat's Settings › Internet or Core).");
        long t0 = System.currentTimeMillis();
        HttpURLConnection h = (HttpURLConnection) new URL(base + "/chat/completions").openConnection();
        if (id != null) LIVE.put(id, h);
        try {
            h.setConnectTimeout(CONNECT_MS); h.setReadTimeout(READ_MS); h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json"); h.setRequestProperty("Authorization", "Bearer " + key);
            if (base.contains("openrouter.ai")) { h.setRequestProperty("HTTP-Referer", "https://github.com/kukirin-ui"); h.setRequestProperty("X-Title", "Meridian"); }
            OutputStream o = h.getOutputStream(); o.write(body.toString().getBytes("UTF-8")); o.close();
            int code = h.getResponseCode();
            InputStream is = code >= 400 ? h.getErrorStream() : h.getInputStream();
            String raw = is == null ? "" : read(is);
            JSONObject r = new JSONObject();
            r.put("code", code); r.put("ms", System.currentTimeMillis() - t0); r.put("model", model); r.put("provider", s.optString("name", p));
            if (code >= 400) { r.put("ok", false); r.put("err", apiError(raw, code)); return r.toString(); }
            JSONObject j = new JSONObject(raw);
            JSONObject m = j.getJSONArray("choices").getJSONObject(0).optJSONObject("message");
            String text = m == null ? "" : m.optString("content", "");
            r.put("ok", text.length() > 0); r.put("text", text);
            if (text.length() == 0) r.put("err", "The model sent an empty answer.");
            JSONObject u = j.optJSONObject("usage"); if (u != null) r.put("usage", u);
            return r.toString();
        } catch (Throwable t) {
            boolean stopped = id != null && !LIVE.containsKey(id);
            return err(stopped ? "Stopped." : "Could not reach " + s.optString("name", p) + ": " + t.getMessage());
        } finally { if (id != null) LIVE.remove(id); h.disconnect(); }
    }

    /* ---------------------------------------------------------------- a key moved from another family app */
    static String adopt(Context c, String json) throws Exception {
        JSONObject in = new JSONObject(json == null ? "{}" : json);
        String p = in.optString("provider", ""), key = in.optString("key", "").trim();
        if (p.length() == 0 || key.length() == 0) return err("Nothing to move.");
        if (secret(c, "hasProviderKey", p) != null) return "{\"ok\":true,\"kept\":\"chat\"}";   /* Chat's own key wins */
        Object st = store(c);
        st.getClass().getMethod("putProviderKey", String.class, String.class).invoke(st, p, key);
        String now = stored(c).optString("provider", "");
        if (now.length() == 0 || secret(c, "hasProviderKey", now) == null) {   /* Chat's seat had no key: the moved one becomes the seat; Chat's page takes it into its settings when it next opens */
            JSONObject s = new JSONObject(); s.put("provider", p); s.put("name", in.optString("name", p));
            s.put("base", in.optString("base", "").replaceAll("/+$", "")); s.put("model", in.optString("model", ""));
            setSeat(c, s.toString());
        }
        return "{\"ok\":true,\"kept\":\"moved\"}";
    }

    /* ---------------------------------------------------------------- Chat's SecretStore (smali), by name */
    static Object store(Context c) throws Exception {
        return Class.forName("com.meridian.shell.SecretStore").getConstructor(Context.class).newInstance(c);
    }

    /** getProviderKey -> the key or null; hasProviderKey -> "1" or null */
    static String secret(Context c, String method, String provider) {
        try {
            Object st = store(c); Method m = st.getClass().getMethod(method, String.class);
            Object v = m.invoke(st, provider);
            if (v instanceof Boolean) return ((Boolean) v) ? "1" : null;
            String k = v == null ? "" : String.valueOf(v);
            return k.length() == 0 ? null : k;
        } catch (Throwable t) { return null; }
    }

    static boolean onVpn(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork(); NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
            return nc != null && nc.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
        } catch (Throwable t) { return false; }
    }

    static String apiError(String raw, int code) {
        String msg = "";
        try { JSONObject j = new JSONObject(raw); Object e = j.opt("error"); msg = e instanceof JSONObject ? ((JSONObject) e).optString("message", "") : String.valueOf(e == null ? "" : e); } catch (Throwable t) { msg = raw; }
        msg = msg.replaceAll("\\s+", " ").trim(); if (msg.length() > 240) msg = msg.substring(0, 240);
        return "HTTP " + code + (code == 401 || code == 403 ? " (the key was refused)" : code == 429 ? " (rate limit)" : "") + (msg.length() > 0 ? ": " + msg : "");
    }

    static String read(InputStream in) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
        while ((n = in.read(b)) > 0) bo.write(b, 0, n);
        in.close(); return bo.toString("UTF-8");
    }

    static String err(String m) { return "{\"ok\":false,\"err\":" + JSONObject.quote(m) + "}"; }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
