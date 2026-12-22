package meridian.bus.ports;

import meridian.kernel.json.Json;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The port rules Core enforces. Plain Java, no Android: the JVM tests run it as it is. Moved from Clean-Meridian's
 * Core (com.meridian.core.data.PortRules); its own JSON reader is now kernel/json's.
 *
 * Every write to a port (namespace "port.<name>" in FamilyDataProvider) is checked here first:
 *   - the port is declared in bus/ports/conf/ports.json (compiled into Ports.java by tools/gen/genports.py)
 *   - the calling app may write it: the owner for tlm/prm ports, any family app for cmd (send) and evr (log),
 *     only the owner may clear its own cmd port (take); kind "qa" (Self-Test's page hook) only from Core, and an ask of
 *     another app (cmd.ask.<app>) only from Core, whose own ask port takes answers and nothing else
 *   - the value is JSON and matches the port's schema (type, required, properties, enum, minimum, maximum, maxLength, items)
 *   - it is at most the port's maxBytes long (MAX_BYTES unless the topology says otherwise)
 *   - a keyed port is written one entry per key (a job id): Core checks the key with checkKey
 * Android tells Core which package is calling (ContentProvider.getCallingPackage), so an app cannot write as another.
 */
public final class PortRules {
    public static final int MAX_BYTES = 65536;
    /** the cmd kind of Self-Test's page hook; Core alone may send it */
    public static final String QA = "qa";
    /** the ports an ask travels on (AskDesk): only Core puts an ask on an app's, only an answer goes on Core's own */
    public static final String ASK_PORT = "cmd.ask.", ASK = "ask", ASK_STOP = "ask-stop", ASK_ANSWER = "ask-answer";
    private PortRules() { }

    static final Map<String, String[]> PORTS = new HashMap<String, String[]>();      // name -> {type, owner, schema, keyed, maxBytes}
    static final Map<String, String> APP_OF_PKG = new HashMap<String, String>();
    static final Map<String, Object> SCHEMA = new HashMap<String, Object>();
    static {
        for (String[] a : Ports.APPS) APP_OF_PKG.put(a[1], a[0]);
        for (String[] p : Ports.ALL) { PORTS.put(p[0], new String[] { p[1], p[2], p[3], p[4], p[5] }); SCHEMA.put(p[0], parse(p[3])); }
    }

    /** The family app id of a package ("chat"), or null when it is not a family app. */
    public static String appOf(String pkg) { return pkg == null ? null : APP_OF_PKG.get(pkg); }
    /** The package of a family app id ("parallel" -> "com.meridian.parallel"), or null. */
    public static String pkgOf(String app) { if (app == null) return null; for (String[] a : Ports.APPS) if (a[0].equals(app)) return a[1]; return null; }
    /** The app that owns a port (a cmd port's reader), or null. */
    public static String ownerOf(String port) { String[] p = PORTS.get(port); return p == null ? null : p[1]; }
    public static boolean declared(String port) { return PORTS.containsKey(port); }
    /** 3.0.15: the topology's fingerprint (tools/gen/genports.py), the one an app's check-in is compared with (Roster) */
    public static String topo() { return Ports.TOPO; }
    public static String typeOf(String port) { String[] p = PORTS.get(port); return p == null ? null : p[0]; }
    public static boolean keyed(String port) { String[] p = PORTS.get(port); return p != null && "1".equals(p[3]); }
    public static int maxBytes(String port) { String[] p = PORTS.get(port); try { return p == null ? MAX_BYTES : Integer.parseInt(p[4]); } catch (NumberFormatException e) { return MAX_BYTES; } }

    /** null when key fits the port: a keyed port needs a key (letters, digits, _ . : -, at most 64), any other port none */
    public static String checkKey(String port, String key) {
        boolean has = key != null && key.length() > 0;
        if (keyed(port)) return has && key.length() <= 64 && key.matches("[A-Za-z0-9_.:-]+") ? null : port + " needs a key (a-z, 0-9, _ . : -, at most 64)";
        return has ? port + " has one value, no key" : null;
    }

    /**
     * null when the write is allowed, otherwise why not.
     * op: "pub" (tlm, prm), "send" (cmd), "log" (evr), "take" (cmd, clears it; json may be null)
     */
    public static String check(String op, String port, String app, String json) {
        String[] p = PORTS.get(port);
        if (p == null) return "undeclared port " + port + " (add it to bus/ports/conf/ports.json)";
        if (app == null) return "not a family app";
        String type = p[0], owner = p[1];
        if ("pub".equals(op)) {
            if (!"tlm".equals(type) && !"prm".equals(type)) return port + " is a " + type + " port: use " + ("cmd".equals(type) ? "send" : "log");
            if (!owner.equals(app)) return app + " does not own " + port + " (owner: " + owner + ")";
        } else if ("send".equals(op)) {
            if (!"cmd".equals(type)) return port + " is not a cmd port";
        } else if ("log".equals(op)) {
            if (!"evr".equals(type)) return port + " is not an evr port";
        } else if ("take".equals(op)) {
            if (!"cmd".equals(type)) return port + " is not a cmd port";
            if (!owner.equals(app)) return "only " + owner + " clears " + port;
            return null;
        } else return "unknown op " + op;
        if (json == null) return "no value";
        int max = maxBytes(port);
        if (json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > max) return "value over " + max + " bytes";
        Object v;
        try { v = parse(json); } catch (IllegalArgumentException e) { return "not JSON: " + e.getMessage(); }
        /* Self-Test's page hook (CLAUDE2-TASKS-8): only Core may ask a page to run one of its checks; Android names the writer */
        if ("cmd".equals(type) && v instanceof Map && QA.equals(((Map<?, ?>) v).get("kind")) && !"core".equals(app)) return "only Core sends " + QA + " to an app";
        if (port.startsWith(ASK_PORT)) {
            Object kind = v instanceof Map ? ((Map<?, ?>) v).get("kind") : null;
            if ("core".equals(owner) ? !ASK_ANSWER.equals(kind) : ASK_ANSWER.equals(kind)) return port + " does not take kind " + kind;
            if (!"core".equals(owner) && !"core".equals(app)) return "an ask goes through Core, never from app to app";
        }
        return validate(SCHEMA.get(port), v, "$");
    }

    /** The stored form: what was written, by whom, in which order. seq only grows per port. */
    public static String envelope(long seq, long at, String from, String json) {
        return "{\"seq\":" + seq + ",\"at\":" + at + ",\"from\":\"" + from + "\",\"data\":" + json + "}";
    }
    /** seq of a stored envelope, 0 when there is none. */
    public static long seqOf(String env) {
        if (env == null) return 0;
        try { Object o = parse(env); if (o instanceof Map) { Object s = ((Map<?, ?>) o).get("seq"); if (s instanceof Number) return ((Number) s).longValue(); } }
        catch (IllegalArgumentException e) { /* The stored text is not an envelope; seq is then 0. https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/lang/IllegalArgumentException.html */ }
        return 0;
    }

    /* ---------- schema check (the JSON Schema keywords the topology uses) ---------- */
    @SuppressWarnings("unchecked")
    static String validate(Object schema, Object v, String at) {
        if (!(schema instanceof Map)) return null;
        Map<String, Object> s = (Map<String, Object>) schema;
        Object type = s.get("type");
        if (type instanceof String && !isType((String) type, v)) return at + " should be " + type;
        Object en = s.get("enum");
        if (en instanceof List && !((List<Object>) en).contains(v)) return at + " is not one of " + en;
        if (v instanceof Number) {
            double d = ((Number) v).doubleValue();
            if (s.get("minimum") instanceof Number && d < ((Number) s.get("minimum")).doubleValue()) return at + " is below " + s.get("minimum");
            if (s.get("maximum") instanceof Number && d > ((Number) s.get("maximum")).doubleValue()) return at + " is above " + s.get("maximum");
        }
        if (v instanceof String && s.get("maxLength") instanceof Number && ((String) v).length() > ((Number) s.get("maxLength")).intValue()) return at + " is longer than " + s.get("maxLength");
        if (v instanceof Map) {
            Map<String, Object> o = (Map<String, Object>) v;
            if (s.get("required") instanceof List) for (Object r : (List<Object>) s.get("required")) if (!o.containsKey(r)) return at + "." + r + " is missing";
            if (s.get("properties") instanceof Map) {
                Map<String, Object> props = (Map<String, Object>) s.get("properties");
                for (Map.Entry<String, Object> e : o.entrySet()) {
                    if (!props.containsKey(e.getKey())) continue;
                    String err = validate(props.get(e.getKey()), e.getValue(), at + "." + e.getKey());
                    if (err != null) return err;
                }
            }
        }
        if (v instanceof List && s.get("items") != null) {
            List<Object> l = (List<Object>) v;
            for (int i = 0; i < l.size(); i++) { String err = validate(s.get("items"), l.get(i), at + "[" + i + "]"); if (err != null) return err; }
        }
        return null;
    }
    static boolean isType(String t, Object v) {
        if ("object".equals(t)) return v instanceof Map;
        if ("array".equals(t)) return v instanceof List;
        if ("string".equals(t)) return v instanceof String;
        if ("boolean".equals(t)) return v instanceof Boolean;
        if ("number".equals(t)) return v instanceof Number;
        if ("integer".equals(t)) return v instanceof Number && ((Number) v).doubleValue() == Math.rint(((Number) v).doubleValue());
        if ("null".equals(t)) return v == null;
        return true;
    }

    /** JSON for the rules: kernel/json, the one reader (Map, List, String, Double, Boolean, null) */
    public static Object parse(String s) { return Json.parse(s); }
}
