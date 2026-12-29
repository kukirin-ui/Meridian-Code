package meridian.core.settings;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The family's switches by name: the internet for the family, the internet for Core, large downloads on mobile data, each
 * app's helper and the Translator. One place says whether each is on and what stops while it is off, so Health, Aurora and
 * the Board (care/maintenance SwitchLook) tell the same thing, and one place changes them (SettingsApi.turn). Core never changes one by itself.
 */
public final class Switches {
    private Switches() { }

    public static final String INTERNET = "internet", CORE_INTERNET = "core-internet", MOBILE = "mobile-data", HELPER = "helper-", TRANSLATOR = "translator";
    /** the repair of a switch that is off (care/health): this and the switch's id */
    public static final String REPAIR = "switch:";

    public static List<String> ids() {
        List<String> l = new ArrayList<>(List.of(INTERNET, CORE_INTERNET, MOBILE));
        for (String a : Suite.APPS) l.add(HELPER + a);
        l.add(TRANSLATOR);
        return l;
    }

    public static boolean on(Suite.State s, String id) {
        if (INTERNET.equals(id)) return s.netMaster;
        if (CORE_INTERNET.equals(id)) return s.netCore;
        if (MOBILE.equals(id)) return s.netMobile;
        return s.helperOn(TRANSLATOR.equals(id) ? id : id.substring(HELPER.length()));
    }

    /** null when changed, else why not */
    public static String set(Suite.State s, String id, boolean on) {
        if (id == null || !ids().contains(id)) return "there is no switch " + id;
        if (INTERNET.equals(id)) return Suite.net(s, "master", on);
        if (CORE_INTERNET.equals(id)) return Suite.net(s, "core", on);
        if (MOBILE.equals(id)) return Suite.net(s, "mobile", on);
        return Suite.helper(s, TRANSLATOR.equals(id) ? id : id.substring(HELPER.length()), on);
    }

    static String app(String id) {
        String a = id.substring(HELPER.length());
        return "nullcloud".equals(a) ? "NullCloud" : Character.toUpperCase(a.charAt(0)) + a.substring(1);
    }

    public static String name(String id) {
        if (INTERNET.equals(id)) return "The internet for the whole family";
        if (CORE_INTERNET.equals(id)) return "The internet for Core";
        if (MOBILE.equals(id)) return "The lasting yes to mobile data";
        return TRANSLATOR.equals(id) ? "The Translator" : app(id) + "'s helper";
    }

    /** what stops while it is off */
    public static String cost(String id) {
        if (INTERNET.equals(id)) return "no app of the family goes online: web search, downloads and updates wait.";
        if (CORE_INTERNET.equals(id)) return "Core downloads nothing: setup, models and updates wait.";
        if (MOBILE.equals(id)) return "Core asks before each large download, or waits for Wi-Fi.";
        if (TRANSLATOR.equals(id)) return "the models get Croatian as you wrote it.";
        return app(id) + " works, but learns nothing and suggests nothing by itself.";
    }

    /** one sentence: the switch as it is now */
    public static String words(Suite.State s, String id) { return name(id) + (on(s, id) ? " is on." : " is off: " + cost(id)); }
    /** comes switched off, so off is no finding */
    public static boolean offIsFine(String id) { return TRANSLATOR.equals(id) || MOBILE.equals(id); }

    /** the list Aurora reads: {id, name, on, words} */
    public static List<Object> list(Suite.State s) {
        List<Object> out = new ArrayList<>();
        for (String id : ids()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id); m.put("name", name(id)); m.put("on", on(s, id)); m.put("words", words(s, id));
            out.add(m);
        }
        return out;
    }
}
