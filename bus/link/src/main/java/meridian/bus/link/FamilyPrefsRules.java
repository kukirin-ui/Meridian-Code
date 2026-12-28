package meridian.bus.link;

import java.util.List;
import java.util.Map;
import meridian.core.settings.FamilyPrefsShape;
import meridian.kernel.json.Json;

/**
 * The family's shared settings, as the old Chat shell kept them (smali FamilyPrefs.a, FamilyPrefs$Link.get and put):
 * only the shared keys pass, each a true/false or a word of at most 24 characters; the newest copy among Core and the family
 * apps wins.
 */
public final class FamilyPrefsRules {
    private FamilyPrefsRules() { }

    /** the one list, in core/settings */
    public static final String[] KEYS = FamilyPrefsShape.KEYS;
    /** the family apps that keep a copy (Core's comes first) */
    public static final String[] APPS = { "com.meridian.shell.gaming", "com.meridian.parallel", "com.meridian.parallel.private", "com.meridian.chat", "com.meridian.chat.private", "com.meridian.nullcloud" };
    public static final String CORE_PREFS = "content://" + FamilyPrefsShape.AUTHORITY + "/" + FamilyPrefsShape.PATH, CHANGED = FamilyPrefsShape.ACTION_CHANGED, PERMISSION = FamilyPrefsShape.PERMISSION;

    /** a: what passes of a settings text, in the old key order; nothing on a text that is not an object */
    public static Map<String, Object> filter(String json) { return FamilyPrefsShape.filter(json); }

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
