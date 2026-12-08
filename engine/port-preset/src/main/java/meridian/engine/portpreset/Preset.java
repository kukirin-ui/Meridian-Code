package meridian.engine.portpreset;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * One port's preset, the same format for every port (conf/presets/PORT.env; on the phone ~/.meridian/ports/PORT/preset.env):
 * its role (chat, embedding, rerank), port, build, model, context, threads, cores, GPU layers, llama-server options and how
 * long a start may take. Lines KEY='value'; # starts a comment; the first value of a key counts.
 * The checks are script/check.sh's, in the same order, so Core refuses a preset before it reaches the phone (PresetTest
 * runs both on the same presets).
 */
public final class Preset {
    public static final List<String> KEYS = List.of("ROLE", "PORT", "BUILD", "MODEL", "CTX", "THREADS", "CORES", "NGL", "ARGS", "WAIT");
    public static final List<String> ROLES = List.of("chat", "embedding", "rerank");
    private static final Pattern LINE = Pattern.compile("^([A-Z]+)='([^']*)'.*$");
    private static final Pattern DIGITS = Pattern.compile("\\d+"), CORES = Pattern.compile("[0-9,-]*"), ARGS = Pattern.compile("[A-Za-z0-9_.,:=+/ -]*");

    public final Map<String, String> values;
    private Preset(Map<String, String> v) { values = v; }

    public String get(String k) { return values.getOrDefault(k, ""); }
    public int port() { return Integer.parseInt(get("PORT")); }
    public String role() { return get("ROLE"); }

    public static Preset read(String text) {
        Map<String, String> v = new LinkedHashMap<>();
        for (String l : text.split("\n", -1)) { Matcher m = LINE.matcher(l); if (m.matches() && !v.containsKey(m.group(1))) v.put(m.group(1), m.group(2)); }
        return new Preset(v);
    }

    /** the first key that is wrong, as check.sh names it; null when the preset may be started */
    public String problem() {
        for (String k : List.of("PORT", "CTX", "THREADS", "NGL", "WAIT")) if (!DIGITS.matcher(get(k)).matches()) return k;
        if (get("PORT").length() > 5 || Integer.parseInt(get("PORT")) <= 1024 || Integer.parseInt(get("PORT")) >= 65536) return "PORT";
        if (!ROLES.contains(role())) return "ROLE";
        if (!List.of("gpu", "cpu", "package").contains(get("BUILD"))) return "BUILD";
        if (!get("MODEL").startsWith("/")) return "MODEL";
        if (!CORES.matcher(get("CORES")).matches()) return "CORES";
        if (!ARGS.matcher(get("ARGS")).matches()) return "ARGS";
        String a = " " + get("ARGS") + " ";
        switch (role()) {
            case "embedding": if (!a.contains(" --embedding ") || !a.contains(" --pooling ")) return "ARGS"; break;
            case "rerank": if (!a.contains(" --reranking ") || !a.contains(" --pooling rank ")) return "ARGS"; break;
            default: if (a.contains(" --embedding ") || a.contains(" --reranking ")) return "ARGS";
        }
        return null;
    }

    /** the same preset with one key changed (set.sh's rule: a value holds no ' and no line break) */
    public Preset with(String key, String value) {
        if (!KEYS.contains(key) || value.contains("'") || value.contains("\n")) throw new IllegalArgumentException(key);
        Map<String, String> v = new LinkedHashMap<>(values); v.put(key, value); return new Preset(v);
    }

    /** the preset as the phone keeps it */
    public String text() {
        StringBuilder b = new StringBuilder();
        for (String k : KEYS) b.append(k).append("='").append(get(k)).append("'\n");
        return b.toString();
    }
}
