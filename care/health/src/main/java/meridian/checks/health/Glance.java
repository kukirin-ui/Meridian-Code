package meridian.checks.health;

import java.util.Locale;

/**
 * The words of Core's home-screen widget (M6, front/core AuroraWidget): the phone's temperature and the main model's
 * state, from Core's own readings. Unknown stays unknown: no reading is shown as one.
 */
public final class Glance {
    private Glance() { }

    /** tenths of a degree from the battery (hardware/battery BatteryTemp), -1000 when unknown */
    public static String temperature(int tenths) {
        if (tenths <= -1000 || tenths > 1200) return "Phone: temperature unknown";
        return String.format(Locale.ROOT, "Phone %.1f °C", tenths / 10.0);
    }

    /** the main model port as PortProbe saw it just now */
    public static String model(SelfCheck.Port p) {
        if (p == null) return "Model: not read";
        String where = "Model on " + p.port + ": ";
        if (p.up) return where + "ready";
        if (p.loading) return where + "loading";
        return where + (p.wanted ? "down" : "not answering");   /* wanted: Core knows it should run, so it is down */
    }
}
