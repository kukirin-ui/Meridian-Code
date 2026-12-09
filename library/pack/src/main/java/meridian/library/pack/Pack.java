package meridian.library.pack;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import meridian.kernel.json.Json;

/**
 * The knowledge pack (knowledge-pack.json, a resource of this station: the cards, the agent layer for each model size and the tools of each app)
 * and the agent layer's text for an app: who and where the model is. From meridian-knowledge.js (FAMILY, famOf, fill,
 * sizeFor, agent, prefixFor). Read-only: an owner's edit makes a new pack, it never changes this one.
 */
public final class Pack {
    /** the five apps: id, name, package, whether it runs models */
    public static final String[][] FAMILY = {
        { "core", "Meridian Core", "com.meridian.core", "false" },
        { "chat", "Meridian Chat", "com.meridian.chat", "true" },
        { "gaming", "Meridian Gaming", "com.meridian.shell.gaming", "true" },
        { "parallel", "Parallel", "com.meridian.parallel", "true" },
        { "nullcloud", "NullCloud", "com.meridian.nullcloud", "true" },
    };

    public final String version, prefixSmall;
    public final Map<String, Object> agent;
    public final List<Map<String, Object>> cards;

    @SuppressWarnings("unchecked")
    public Pack(String json) {
        Object o = Json.parse(json);
        if (!(o instanceof Map) || !(((Map<String, Object>) o).get("cards") instanceof List)) throw new IllegalArgumentException("not a knowledge pack");
        Map<String, Object> m = (Map<String, Object>) o;
        version = m.get("version") == null ? "" : String.valueOf(m.get("version"));
        prefixSmall = m.get("prefixSmall") instanceof String ? (String) m.get("prefixSmall") : "";
        agent = m.get("agent") instanceof Map ? (Map<String, Object>) m.get("agent") : new LinkedHashMap<String, Object>();
        List<Map<String, Object>> cs = new ArrayList<>();
        for (Object c : (List<Object>) m.get("cards")) if (c instanceof Map) cs.add((Map<String, Object>) c);
        cards = Collections.unmodifiableList(cs);
    }

    /** the pack this station carries */
    public static Pack builtIn() { return new Pack(text()); }

    /** the pack's JSON as this station carries it (Core's mirror section "pack": the one copy every app's engine reads) */
    public static String text() {
        try (java.io.InputStream in = Pack.class.getResourceAsStream("/knowledge-pack.json")) {
            if (in == null) throw new IllegalStateException("knowledge-pack.json is not on the class path");
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
            return new String(b.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
        } catch (java.io.IOException e) { throw new IllegalStateException(e); }
    }

    /** an app by id or package, or null */
    public static String[] family(String a) {
        String s = a == null ? "" : a.toLowerCase(Locale.ROOT);
        for (String[] f : FAMILY) if (f[0].equals(s) || f[2].equals(s)) return f;
        return null;
    }

    /** {APP} and {TOOLS} filled for an app (chat when none is given) */
    @SuppressWarnings("unchecked")
    public String fill(String t, String app) {
        if (app == null || app.isEmpty()) app = "chat";
        String[] f = family(app);
        Object tools = agent.get("tools") instanceof Map ? ((Map<String, Object>) agent.get("tools")).get(app) : null;
        String tl = tools == null || "".equals(tools) ? "" : String.valueOf(tools);
        return (t == null ? "" : t).replace("{APP}", f != null ? f[1] : "Meridian").replace("{TOOLS}", tl);
    }

    /** mini under 2B (or a tiny context), small under 4B, else full (also when the size is not known) */
    public static String sizeFor(double b, boolean tiny) { return tiny || (b != 0 && b < 2) ? "mini" : b != 0 && b < 4 ? "small" : "full"; }

    /** the agent layer for a model size */
    public String agentText(String app, String size) {
        Object a = agent.get(size == null ? "full" : size);
        if (a == null || "".equals(a)) a = agent.get("small");
        if (a == null || "".equals(a)) a = prefixSmall;
        return fill(String.valueOf(a), app);
    }

    public String prefixFor(String app) { return fill(prefixSmall, app); }
}
