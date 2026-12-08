package meridian.engine.startport;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * One port's preset (conf/presets/PORT.env; on the phone ~/.meridian/ports/PORT/preset.env): its build, model, context,
 * threads, cores, GPU layers, llama-server options and how long a start may take. Lines KEY='value'; # starts a comment.
 * Checked with the same rules script/start.sh applies, so Core refuses a preset before it reaches the phone.
 */
public final class Preset {
    public static final List<String> KEYS = List.of("PORT", "BUILD", "MODEL", "CTX", "THREADS", "CORES", "NGL", "ARGS", "WAIT");
    private static final Pattern LINE = Pattern.compile("^([A-Z]+)='([^']*)'.*$");
    private static final Pattern DIGITS = Pattern.compile("\\d+"), CORES = Pattern.compile("[0-9,-]*"), ARGS = Pattern.compile("[A-Za-z0-9_.,:=+/ -]*");

    public final Map<String, String> values;
    private Preset(Map<String, String> v) { values = v; }

    public String get(String k) { return values.getOrDefault(k, ""); }
    public int port() { return Integer.parseInt(get("PORT")); }

    /** reads a preset; the first value of a key counts, as in the script */
    public static Preset read(String text) {
        Map<String, String> v = new LinkedHashMap<>();
        for (String l : text.split("\n", -1)) { Matcher m = LINE.matcher(l); if (m.matches() && !v.containsKey(m.group(1))) v.put(m.group(1), m.group(2)); }
        return new Preset(v);
    }

    /** what is wrong with it, by key, in the order the script checks; empty when it may be started */
    public List<String> problems() {
        List<String> p = new ArrayList<>();
        for (String k : List.of("PORT", "CTX", "THREADS", "NGL", "WAIT")) if (!DIGITS.matcher(get(k)).matches()) p.add(k);
        if (!p.contains("PORT") && (get("PORT").length() > 5 || Integer.parseInt(get("PORT")) <= 1024 || Integer.parseInt(get("PORT")) >= 65536)) p.add("PORT");
        if (!List.of("gpu", "cpu", "package").contains(get("BUILD"))) p.add("BUILD");
        if (!get("MODEL").startsWith("/")) p.add("MODEL");
        if (!CORES.matcher(get("CORES")).matches()) p.add("CORES");
        if (!ARGS.matcher(get("ARGS")).matches()) p.add("ARGS");
        return p;
    }

    /** the preset as the phone keeps it */
    public String text() {
        StringBuilder b = new StringBuilder();
        for (String k : KEYS) b.append(k).append("='").append(get(k)).append("'\n");
        return b.toString();
    }
}
