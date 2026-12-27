package meridian.reach;

import java.util.Map;

import meridian.kernel.json.Json;

/** The slice of Core's port rules Reach and fake-core both enforce. The family provider keeps the rest. */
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
