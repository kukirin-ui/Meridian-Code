package meridian.bus.link;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;

/**
 * The family's shared settings, as the old Chat shell kept them (smali FamilyPrefs.a, FamilyPrefs$Link.get and put):
 * only seven keys pass, each a true/false or a word of at most 24 characters; the newest copy among Core and the family
 * apps wins; a write that changes nothing is not made.
 */
public final class FamilyPrefsRules {
    private FamilyPrefsRules() { }

    public static final String[] KEYS = { "theme", "lang", "motion", "haptics", "notices", "refresh", "vpnOnly" };
    /** the family apps that keep a copy (Core's comes first) */
    public static final String[] APPS = { "com.meridian.shell.gaming", "com.meridian.parallel", "com.meridian.parallel.private", "com.meridian.chat", "com.meridian.chat.private", "com.meridian.nullcloud" };
    public static final String CORE_PREFS = "content://com.meridian.core.familyprefs/prefs", CHANGED = "com.meridian.FAMILY_PREFS_CHANGED", PERMISSION = "com.meridian.permission.FAMILY_PREFS";

    /** a: what passes of a settings text, in the old key order; nothing on a text that is not an object */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> filter(String json) {
        Map<String, Object> out = new LinkedHashMap<>();
        Object o;
        try { o = Json.parse(json == null ? "{}" : json); } catch (Exception e) { return out; }
        if (!(o instanceof Map)) return out;
        Map<String, Object> m = (Map<String, Object>) o;
        for (String k : KEYS) {
            Object v = m.get(k);
            if (v instanceof Boolean) out.put(k, v);
            else if (v instanceof String && ((String) v).length() <= 24) out.put(k, v);
        }
        return out;
    }

    /** put: the same keys with the same values (as text) as what is kept already */
    public static boolean same(Map<String, Object> in, Map<String, Object> kept) {
        if (in.size() != kept.size()) return false;
        for (Map.Entry<String, Object> e : in.entrySet()) if (!String.valueOf(e.getValue()).equals(String.valueOf(kept.get(e.getKey())))) return false;
        return true;
    }

    /** get: Core's copy, else the newest app copy; the page gets the filtered settings with _ts, or "" */
    public static String pick(Object[] core, List<Object[]> apps) {
        String json = null; long ts = 0;
        if (core != null) { json = (String) core[0]; ts = (Long) core[1]; }
        else {
            long best = -1;
            for (Object[] a : apps) if (a != null && (Long) a[1] > best) { best = (Long) a[1]; json = (String) a[0]; }
            ts = best;
        }
        if (json == null || ts <= 0) return "";
        Map<String, Object> f = filter(json); f.put("_ts", ts);
        return Json.json(f);
    }
}
