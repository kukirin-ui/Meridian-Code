package meridian.reach;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * The slice of Core's port rules Reach and fake-core both enforce.
 * evr.log matches bus/ports/conf/ports.json: an object, what required, level one of info, warn, error.
 */
public final class PortGate {
    private PortGate() { }

    public static String pub(String app, String port, String json) {
        if (!"reach".equals(app)) return "Only Reach writes its check-in.";
        if (!"tlm.app.reach".equals(port)) return "Reach cannot publish " + port + ".";
        if (json == null || json.length() > 65536) return "The check-in is too large.";
        try {
            Object o = Json.parse(json);
            if (!(o instanceof Map) || !"reach".equals(String.valueOf(((Map<?, ?>) o).get("app"))))
                return "The check-in must name Reach.";
        } catch (RuntimeException e) { return "The check-in could not be read."; }
        return null;
    }

    /** Null when a log write matches evr.log. Any other port, or a value without what, is refused. */
    public static String log(String app, String port, String json) {
        if (app == null) return "not a family app";
        if (!"evr.log".equals(port)) return (port == null ? "" : port) + " is not an evr port";
        if (json == null) return "no value";
        if (json.getBytes(StandardCharsets.UTF_8).length > 65536) return "value over 65536 bytes";
        Object o;
        try { o = Json.parse(json); }
        catch (RuntimeException e) { return "not JSON"; }
        if (!(o instanceof Map)) return "evr.log should be an object";
        Map<?, ?> m = (Map<?, ?>) o;
        Object what = m.get("what");
        if (!(what instanceof String)) return "$.what is missing";
        if (((String) what).length() > 200) return "$.what is longer than 200";
        if (m.containsKey("level")) {
            Object level = m.get("level");
            if (!"info".equals(level) && !"warn".equals(level) && !"error".equals(level)) return "$.level is not one of info, warn, error";
        }
        return null;
    }

    /** Unwrap a Core envelope, or return the text when a test double stored the data itself. */
    public static String unwrap(String stored) {
        if (stored == null) return null;
        try {
            Object o = Json.parse(stored);
            if (o instanceof Map && ((Map<?, ?>) o).containsKey("data") && ((Map<?, ?>) o).containsKey("seq")) {
                Object data = ((Map<?, ?>) o).get("data");
                if (data == null) return null;
                return data instanceof String ? (String) data : Json.json(data);
            }
        } catch (RuntimeException ignored) { /* not an envelope; the stored text is the data */ }
        return stored;
    }
}
