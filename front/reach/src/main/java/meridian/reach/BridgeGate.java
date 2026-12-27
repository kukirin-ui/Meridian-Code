package meridian.reach;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

import meridian.kernel.json.Json;

/** The page bridge refuses any page that is not Reach's own, and any call it does not know. */
public final class BridgeGate {
    private static final String[] METHODS = { "state", "net", "clearJournal", "self", "openCore", "back" };
    private BridgeGate() { }

    public static boolean own(String url) {
        return url != null && (Name.PAGE.equals(url) || url.startsWith("file:///android_asset/www/"));
    }

    /** Null when the call may run. Otherwise a page document whose lead is the reason. */
    public static String refuse(String pageUrl, String method, String args) {
        if (!own(pageUrl)) return err("This page is not Meridian Reach.");
        boolean known = false;
        for (int i = 0; i < METHODS.length; i++) if (METHODS[i].equals(method)) known = true;
        if (!known) return err("Reach does not do that.");
        if (args != null && args.length() > 10000) return err("That is too large to read here.");
        return null;
    }

    public static String err(String why) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        m.put("screen", "need");
        m.put("title", Name.TITLE);
        m.put("banner", "");
        m.put("lead", why);
        m.put("rows", new ArrayList<Object>());
        m.put("journal", new ArrayList<Object>());
        m.put("self", new ArrayList<Object>());
        m.put("actions", new ArrayList<Object>());
        m.put("launch", "");
        return Json.json(m);
    }
}
