package meridian.core.settings;

import java.util.LinkedHashMap;
import java.util.Map;

import meridian.kernel.json.Json;

/**
 * The family's shared settings, in one place: the keys, the defaults Core stores when it has none, and which
 * values may pass between apps (a boolean, or a word of at most 24 characters). Core's FamilyPrefs and the apps'
 * FamilyPrefsRules both call this. They do not keep a second list.
 */
public final class FamilyPrefsShape {
    private FamilyPrefsShape() { }

    public static final String[] KEYS = { "theme", "lang", "motion", "haptics", "notices", "refresh", "vpnOnly", "lights", "level", "showcase" };
    /** a shared string longer than this does not pass */
    public static final int MAX_TEXT = 24;
    public static final String AUTHORITY = "com.meridian.core.familyprefs";
    public static final String PATH = "prefs";
    public static final String ACTION_CHANGED = "com.meridian.FAMILY_PREFS_CHANGED";
    public static final String PERMISSION = "com.meridian.permission.FAMILY_PREFS";

    /** Core's stored default when it has no settings yet. vpnOnly is not in the default; it arrives when an app sets it. */
    public static Map<String, Object> defaults() {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("theme", "dark");
        m.put("lang", "en");
        m.put("motion", "system");
        m.put("lights", "on");
        m.put("haptics", Boolean.TRUE);
        m.put("notices", Boolean.TRUE);
        m.put("refresh", "auto");
        return m;
    }

    /** what passes of a settings text, in KEYS order; nothing on a text that is not an object */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> filter(String json) {
        Map<String, Object> out = new LinkedHashMap<String, Object>();
        Object o;
        try { o = Json.parse(json == null ? "{}" : json); } catch (RuntimeException e) { return out; }
        if (!(o instanceof Map)) return out;
        Map<String, Object> m = (Map<String, Object>) o;
        for (String k : KEYS) {
            Object v = m.get(k);
            if (v instanceof Boolean) out.put(k, v);
            else if (v instanceof String && ((String) v).length() <= MAX_TEXT) out.put(k, v);
        }
        return out;
    }
}
