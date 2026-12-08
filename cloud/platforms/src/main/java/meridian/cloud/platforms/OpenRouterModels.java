package meridian.cloud.platforms;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;

/**
 * The page's openRouterModels, written in Java from the old Chat shell's smali (Deck.openRouterModels): OpenRouter's
 * model list with the owner's key, the first 80 as {id, name}. Answers word for word:
 * {"ok":false,"error":"no-key"}, {"ok":false,"error":"http"} (4xx/5xx), {"ok":false,"error":"fail"}, {"ok":true,"models":[...]}.
 */
public final class OpenRouterModels {
    private OpenRouterModels() { }

    public static final String URL = "https://openrouter.ai/api/v1/models";

    public static String fetch(String key) { return fetch(URL, key); }

    public static String fetch(String url, String key) {
        if (key == null || key.isEmpty()) return "{\"ok\":false,\"error\":\"no-key\"}";
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(30000);
            c.setRequestProperty("Authorization", "Bearer " + key);
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n;
            while (in != null && (n = in.read(b)) >= 0) { bo.write(b, 0, n); if (bo.size() > 2000000) break; }
            String body = bo.toString("UTF-8");
            if (code >= 400) return "{\"ok\":false,\"error\":\"http\"}";
            return list(body);
        } catch (Exception e) { return "{\"ok\":false,\"error\":\"fail\"}"; }
    }

    /** the answer from OpenRouter's body: up to 80 models that have an id, name defaulting to the id */
    @SuppressWarnings("unchecked")
    public static String list(String body) throws Exception {
        Object o = Json.parse(body);
        if (!(o instanceof Map)) throw new Exception("not an object");
        Object data = ((Map<String, Object>) o).get("data");
        List<Object> out = new ArrayList<>();
        if (data instanceof List) for (Object x : (List<Object>) data) {
            if (out.size() >= 80) break;
            if (!(x instanceof Map)) continue;
            Map<String, Object> m = (Map<String, Object>) x;
            String id = m.get("id") instanceof String ? (String) m.get("id") : "";
            if (id.isEmpty()) continue;
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("id", id); r.put("name", m.get("name") instanceof String ? m.get("name") : id);
            out.add(r);
        }
        Map<String, Object> a = new LinkedHashMap<>(); a.put("ok", Boolean.TRUE); a.put("models", out);
        return Json.json(a);
    }
}
