package meridian.cloud.complete;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.function.BooleanSupplier;
import java.util.function.Predicate;
import meridian.cloud.platforms.Providers;
import meridian.core.secrets.Secrets;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Chat's online models, written in Java from the old shell's smali (ChatClient): an OpenAI-style /chat/completions call
 * with the provider's key, as one answer (complete) or with tools (completeWithTools). Answers and errors are the old
 * words; the cost is the provider's, else $0.15 per million prompt tokens and $0.60 per million reply tokens.
 */
public final class ChatClient {
    private final Secrets secrets;
    private final BooleanSupplier vpn;
    private final Predicate<String> networkAllowed, localUrl;
    private final BooleanSupplier onlineEnabled;

    /** Production constructor: the caller injects the shared phone network gate; Cloud's product policy remains central. */
    public ChatClient(Secrets secrets, BooleanSupplier vpnActive, Predicate<String> networkAllowed, Predicate<String> localUrl) {
        this(secrets, vpnActive, networkAllowed, localUrl, OnlinePolicy::enabled);
    }

    /** Test seam for the loopback HTTP fixture; production callers must use the network-gated constructor. */
    ChatClient(Secrets secrets, BooleanSupplier vpnActive) {
        this(secrets, vpnActive, url -> true, url -> true, () -> true);
    }

    ChatClient(Secrets secrets, BooleanSupplier vpnActive, Predicate<String> networkAllowed, Predicate<String> localUrl, BooleanSupplier onlineEnabled) {
        this.secrets = secrets; this.vpn = vpnActive;
        this.networkAllowed = networkAllowed; this.localUrl = localUrl; this.onlineEnabled = onlineEnabled;
    }

    private String gateError(String base) {
        if (networkAllowed == null || !networkAllowed.test(base)) {
            return err("offline", "Offline: the internet is switched off by Meridian's app, family or hard-offline gate.");
        }
        if (localUrl == null || !localUrl.test(base)) {
            if (onlineEnabled == null || !onlineEnabled.getAsBoolean()) return err("online-off", OnlinePolicy.OFF_WHY);
        }
        return null;
    }

    static String err(String code, String message) {
        try { return new JSONObject().put("ok", false).put("error", code).put("message", message).toString(); } catch (Exception e) { return "{\"ok\":false,\"error\":\"fail\"}"; }
    }

    /** the provider's cost, else the estimate */
    static double estimateCost(JSONObject usage) {
        if (usage == null) return 0;
        if (usage.has("cost")) return usage.optDouble("cost", 0);
        if (usage.has("total_cost")) return usage.optDouble("total_cost", 0);
        return usage.optInt("prompt_tokens", 0) / 1000000.0 * 0.15 + usage.optInt("completion_tokens", 0) / 1000000.0 * 0.6;
    }

    /** at most about 2,000,000 characters */
    static String read(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder b = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            char[] c = new char[4096]; int n;
            while ((n = r.read(c)) >= 0) { b.append(c, 0, n); if (b.length() > 2000000) break; }
        }
        return b.toString();
    }

    /** custom: https, or http on this phone; else the provider's base */
    static String resolveBase(String provider, JSONObject req) {
        if ("custom".equals(provider)) {
            String b = req.optString("baseUrl", "").trim().replaceAll("/+$", "").replaceAll("(?i)/chat/completions$", "");
            return b.matches("(?i)^(https://.+|http://(127\\.0\\.0\\.1|localhost)(:[0-9]+)?(/.*)?)$") ? b : null;
        }
        Providers.Provider p = Providers.of(provider);
        return p == null ? null : p.base.replaceAll("/+$", "");
    }

    /** first 280 characters, keys hidden */
    static String shortErr(String s) {
        if (s == null) return "error";
        if (s.length() > 280) s = s.substring(0, 280);
        return s.replaceAll("(?i)sk-[a-zA-Z0-9-_]{10,}", "[redacted]");
    }

    HttpURLConnection post(String base, String provider, String key, JSONObject body, int readMs) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(base.concat("/chat/completions")).openConnection();
        c.setConnectTimeout(20000); c.setReadTimeout(readMs);
        c.setRequestMethod("POST"); c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        c.setRequestProperty("Authorization", "Bearer ".concat(key));
        if ("openrouter".equals(provider)) { c.setRequestProperty("HTTP-Referer", "https://meridian.local/chat"); c.setRequestProperty("X-Title", "Meridian Chat"); }
        byte[] b = body.toString().getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(b.length);
        try (OutputStream o = c.getOutputStream()) { o.write(b); }
        return c;
    }

    /** {messages, provider, model, baseUrl?, temperature?, vpnOnly?, maxUsdPerTurn?} -> {ok, content, usage?, costUsd, capExceeded?, warning?} */
    public String complete(String json) {
        try {
            JSONObject req = new JSONObject(json == null ? "{}" : json);
            if (req.optBoolean("vpnOnly", false) && !vpn.getAsBoolean()) return err("vpn-required", "Online is set to require an active VPN. Connect a VPN or switch to Local.");
            String provider = req.optString("provider", "openrouter");
            if (!Providers.known(provider)) return err("bad-provider", "Unknown provider. Pick one in Settings.");
            String key = secrets == null ? null : secrets.providerKey(provider);
            if (key == null || key.length() == 0) return err("no-key", "Add an API key for this provider in Settings (stored encrypted on this phone).");
            String base = resolveBase(provider, req);
            if (base == null) return err("bad-url", "Custom provider needs an https base URL ending with a /v1 style path.");
            String gate = gateError(base);
            if (gate != null) return gate;
            String model = Providers.model(provider, req.optString("model", ""));
            if (model.isEmpty()) return err("no-model", "Write the model id in Settings.");
            JSONArray msgs = req.optJSONArray("messages");
            if (msgs == null || msgs.length() == 0) return err("bad-messages", "No messages.");
            JSONObject body = new JSONObject().put("model", model).put("messages", msgs).put("temperature", req.optDouble("temperature", 0.7));
            HttpURLConnection c = post(base, provider, key, body, 120000);
            int code = c.getResponseCode();
            String text = read(code >= 400 ? c.getErrorStream() : c.getInputStream());
            if (code >= 400) return err("http-" + code, shortErr(text));
            JSONObject r = new JSONObject(text);
            String content = "";
            JSONArray ch = r.optJSONArray("choices");
            if (ch != null && ch.length() > 0) { JSONObject m = ch.getJSONObject(0).optJSONObject("message"); if (m != null) content = m.optString("content", ""); }
            JSONObject usage = r.optJSONObject("usage");
            double cost = estimateCost(usage), cap = req.optDouble("maxUsdPerTurn", 0);
            JSONObject out = new JSONObject().put("ok", true).put("content", content);
            if (usage != null) out.put("usage", usage);
            out.put("costUsd", cost);
            if (cap > 0 && cost > cap) out.put("capExceeded", true).put("warning", "This turn exceeded your per-turn cost cap ($" + cap + "). Reply kept; raise the cap or use a cheaper model.");
            return out.toString();
        } catch (Exception e) { return err("fail", e.getMessage() == null ? "request failed" : e.getMessage()); }
    }

    /** as complete, with tools and tool_choice passed on; -> {ok, content, tool_calls:[{id, name, arguments}], usage?, costUsd} */
    public String completeWithTools(String json) {
        try {
            JSONObject req = new JSONObject(json == null ? "{}" : json);
            if (req.optBoolean("vpnOnly", false) && !vpn.getAsBoolean()) return err("vpn-required", "Online requires an active VPN.");
            String provider = req.optString("provider", "openrouter");
            if (!Providers.known(provider)) return err("bad-provider", "Unknown provider.");
            String key = secrets == null ? null : secrets.providerKey(provider);
            if (key == null || key.length() == 0) return err("no-key", "Add an API key for this provider in Settings.");
            String base = resolveBase(provider, req);
            if (base == null) return err("bad-url", "Custom base URL must be https://, or http://127.0.0.1 / http://localhost for a server on this phone.");
            String gate = gateError(base);
            if (gate != null) return gate;
            String model = Providers.model(provider, req.optString("model", ""));
            if (model.isEmpty()) return err("no-model", "Write the model id in Settings.");
            JSONArray msgs = req.optJSONArray("messages");
            if (msgs == null) return err("bad-messages", "No messages.");
            JSONObject body = new JSONObject().put("model", model).put("messages", msgs).put("temperature", req.optDouble("temperature", 0.4));
            if (req.has("tools")) body.put("tools", req.getJSONArray("tools"));
            if (req.has("tool_choice")) body.put("tool_choice", req.get("tool_choice"));
            HttpURLConnection c = post(base, provider, key, body, 180000);
            int code = c.getResponseCode();
            String text = read(code >= 400 ? c.getErrorStream() : c.getInputStream());
            if (code >= 400) return err("http-" + code, shortErr(text));
            JSONObject r = new JSONObject(text);
            JSONArray ch = r.optJSONArray("choices");
            JSONObject m = ch != null && ch.length() > 0 ? ch.getJSONObject(0).optJSONObject("message") : null;
            String content = m != null ? m.optString("content", "") : "";
            if (content == null || "null".equals(content)) content = "";
            JSONArray raw = m != null ? m.optJSONArray("tool_calls") : null, calls = new JSONArray();
            if (raw != null) for (int i = 0; i < raw.length(); i++) {
                JSONObject t = raw.optJSONObject(i);
                if (t == null) continue;
                JSONObject f = t.optJSONObject("function");
                calls.put(new JSONObject().put("id", t.optString("id", "call_" + i)).put("name", f != null ? f.optString("name", "") : "").put("arguments", f != null ? f.optString("arguments", "{}") : "{}"));
            }
            JSONObject usage = r.optJSONObject("usage");
            JSONObject out = new JSONObject().put("ok", true).put("content", content).put("tool_calls", calls);
            if (usage != null) out.put("usage", usage);
            return out.put("costUsd", estimateCost(usage)).toString();
        } catch (Exception e) { return err("fail", e.getMessage() == null ? "request failed" : e.getMessage()); }
    }
}
