package meridian.checks.health;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Asks one model port on the phone whether it answers: GET http://127.0.0.1:<port>/health, as llama.cpp's server
 * answers it (200 when ready, 503 while it is still loading its model). Short timeouts: a port that does not answer in
 * a second and a half is down for this look. How the request is made is a port (Http): the JDK's on the phone, a fake or
 * a local server in tests.
 */
public final class PortProbe {
    private PortProbe() { }

    public static final int CONNECT_MS = 700, READ_MS = 1500;

    /** a status code and the start of the body; an IOException when nothing answered */
    public interface Http { Answer get(String url, int connectMs, int readMs) throws IOException; }
    public static final class Answer { public final int code; public final String body; public Answer(int code, String body) { this.code = code; this.body = body == null ? "" : body; } }

    public static final Http JDK = (url, connectMs, readMs) -> {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(connectMs); h.setReadTimeout(readMs); h.setUseCaches(false);
            int code = h.getResponseCode();
            InputStream in = code >= 400 ? h.getErrorStream() : h.getInputStream();
            String body = "";
            if (in != null) try (InputStream i = in) { byte[] b = i.readNBytes(512); body = new String(b, StandardCharsets.UTF_8); }
            return new Answer(code, body);
        } finally { h.disconnect(); }
    };

    /** wanted: the port was started, or is kept always; only then is "down" a problem */
    public static SelfCheck.Port probe(Http http, int port, String name, boolean wanted) {
        try {
            Answer a = http.get("http://127.0.0.1:" + port + "/health", CONNECT_MS, READ_MS);
            if (a.code == 200) return new SelfCheck.Port(port, name, wanted, true, false, null);
            if (a.code == 503 && a.body.toLowerCase(java.util.Locale.ROOT).contains("loading")) return new SelfCheck.Port(port, name, wanted, false, true, "still loading its model");
            return new SelfCheck.Port(port, name, wanted, false, false, "HTTP " + a.code + (a.body.isEmpty() ? "" : ": " + Catalogue.gist(a.body)));
        } catch (IOException e) {
            return new SelfCheck.Port(port, name, wanted, false, false, e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage()));
        }
    }
}
