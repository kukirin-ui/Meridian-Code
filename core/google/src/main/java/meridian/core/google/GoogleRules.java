package meridian.core.google;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * What Google may do, decided in Core before anything leaves the phone. Plain Java: the JVM tests run it.
 *
 * The services and their addresses: GoogleDoors.
 * One rule for each service; until the owner sets one it is ask, and read for the doors that need no account and hold nothing of his:
 *   off    nothing
 *   ask    every request is shown to the owner first
 *   read   reading goes without a question; what changes or deletes something is still asked every time
 */
public final class GoogleRules {
    private GoogleRules() { }

    public static final String OFF = "off", ASK = "ask", READ = "read";
    public static final String READS = "read", CHANGES = "change", DELETES = "delete";
    /** id, name, address, what it is, group, "open" */
    public static final String[][] SERVICES = GoogleDoors.ALL;
    /** the services of Google Cloud stand under one rule: they are for programmers, and 66 rows would say nothing to the owner */
    public static final String CLOUD = "cloud";
    /** what GleGoo may ask of Meridian itself: the Translator and the library. What they answer may go on to Gemini, so it has a rule like a service of Google */
    public static final String MERIDIAN = "meridian";
    static final int KEEP = 300;

    public static String[] service(String id) { for (String[] s : SERVICES) if (s[0].equals(id)) return s; return null; }

    /** the stored rules; anything that is not a rule of ours is left out */
    public static Map<String, String> read(String stored) {
        Map<String, String> r = new LinkedHashMap<>();
        Object o = null;
        try { o = stored == null ? null : Json.parse(stored); } catch (IllegalArgumentException broken) { return r; }   // nothing readable: every service is asked about
        if (o instanceof Map) for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) if (String.valueOf(e.getKey()).equals(key(String.valueOf(e.getKey()))) && rule(e.getValue())) r.put(String.valueOf(e.getKey()), (String) e.getValue());
        return r;
    }
    /** the name a rule is kept under: the service's own, or "cloud" for all of Google Cloud; null for no service of ours */
    public static String key(String service) { if (CLOUD.equals(service) || MERIDIAN.equals(service)) return service; String[] s = service(service); return s == null ? null : CLOUD.equals(s[4]) ? CLOUD : s[0]; }
    private static boolean rule(Object v) { return OFF.equals(v) || ASK.equals(v) || READ.equals(v); }
    public static String ruleOf(Map<String, String> rules, String service) { String r = rules.get(key(service)); if (r != null) return r; String[] s = service(service); return s != null && "open".equals(s[5]) ? READ : ASK; }

    /** one rule changed by the owner; null when it was, else why not */
    public static String set(Map<String, String> rules, String service, String rule) {
        if (key(service) == null || !key(service).equals(service)) return "Google has no service called " + service + " here.";
        if (!rule(rule)) return "A rule is off, ask or read.";
        rules.put(service, rule);
        return null;
    }

    /** the answer to one request: { answer: yes | ask | no, why } */
    public static Map<String, Object> may(Map<String, String> rules, boolean online, String service, String kind) {
        String[] s = MERIDIAN.equals(service) ? new String[] { MERIDIAN, "Meridian's own knowledge", "", "", MERIDIAN, "" } : service(service);
        if (s == null) return say("no", "Core does not know this service.");
        if (!online) return say("no", "Offline by your choice. Nothing goes to Google.");
        String r = ruleOf(rules, service);
        if (OFF.equals(r)) return say("no", (CLOUD.equals(s[4]) ? "Google Cloud" : s[1]) + " is off in Core.");
        if (READS.equals(kind) && READ.equals(r)) return say("yes", "");
        return say("ask", READS.equals(kind) ? "" : CHANGES.equals(kind) ? "It changes something at Google." : "It can delete something at Google.");
    }
    private static Map<String, Object> say(String answer, String why) { Map<String, Object> m = new LinkedHashMap<>(); m.put("answer", answer); m.put("why", why); return m; }

    /** the list with one more line at its front: {at, service, tool, kind, out, in, end}. Only names and sizes, never what was sent. */
    public static String note(String list, long at, String service, String tool, String kind, long out, long in, String end) {
        List<Object> l = lines(list);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("at", (double) at); m.put("service", key(service) == null ? "" : service); m.put("tool", name(tool)); m.put("kind", READS.equals(kind) || CHANGES.equals(kind) ? kind : DELETES);
        m.put("out", (double) Math.max(0, out)); m.put("in", (double) Math.max(0, in)); m.put("end", "sent".equals(end) || "refused".equals(end) ? end : "failed");
        l.add(0, m);
        while (l.size() > KEEP) l.remove(l.size() - 1);
        return Json.json(l);
    }
    private static String name(String s) { String n = s == null ? "" : s.replaceAll("[^A-Za-z0-9_.-]", ""); return n.length() > 60 ? n.substring(0, 60) : n; }
    public static List<Object> lines(String list) {
        try { Object o = list == null ? null : Json.parse(list); if (o instanceof List) { List<Object> l = new ArrayList<>(); l.addAll((List<?>) o); return l; } }
        catch (IllegalArgumentException broken) { return new ArrayList<>(); }   // a list that cannot be read begins anew
        return new ArrayList<>();
    }

    /** what both pages show: the services with their rules, whether Google may be reached at all, and the last lines */
    public static Map<String, Object> state(Map<String, String> rules, boolean online, String list, int last) {
        Map<String, Object> o = new LinkedHashMap<>(); List<Object> s = new ArrayList<>();
        for (String[] x : SERVICES) { Map<String, Object> m = new LinkedHashMap<>(); m.put("id", x[0]); m.put("name", x[1]); m.put("url", x[2]); m.put("about", x[3]); m.put("group", x[4]); m.put("open", "open".equals(x[5])); m.put("rule", ruleOf(rules, x[0])); s.add(m); }
        List<Object> l = lines(list); o.put("meridian", ruleOf(rules, MERIDIAN));
        o.put("online", online); o.put("services", s); o.put("seen", new ArrayList<>(l.subList(0, Math.min(last, l.size()))));
        return o;
    }
}
