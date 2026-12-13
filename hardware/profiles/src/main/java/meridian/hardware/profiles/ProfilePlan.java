package meridian.hardware.profiles;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The one plan of what a game profile changes on the screen (2026-12-13): brightness, automatic brightness, rotation and
 * the screen timeout, with one set of limits. Gaming standalone writes it with Android's own API (Settings.System, the
 * owner's "Modify system settings" yes); Core, connected, writes the same plan through its helper (shell()). Before this
 * the two did not agree (brightness 10..255 here, 1..255 there; timeout at least 15 s here, 10 s there; automatic
 * brightness always off here, the profile's choice there).
 *
 * Limits: brightness 10..255 (Android's range is 1..255; below 10 a phone screen is near black in daylight), the timeout at
 * least 15 s (Android's own shortest choice). The owner's settings are saved once, before the first change for a game, and
 * never overwritten while that game's profile is on (keep()): a restart in the middle of a game must not save the game's
 * values as the owner's. Plain Java: the JVM test runs it.
 */
public final class ProfilePlan {
    private ProfilePlan() { }

    public static final int BRIGHT_MIN = 10, BRIGHT_MAX = 255, BRIGHT_DEFAULT = 180, TIMEOUT_MIN = 15_000, TIMEOUT_DEFAULT = 300_000;
    /** what is saved before a profile and put back after it, in this order */
    public static final String[] SAVED = { "screen_brightness", "screen_brightness_mode", "accelerometer_rotation", "screen_off_timeout" };

    /**
     * The system settings a profile sets, by name, in the order to write them. Only what the profile names: a profile that
     * names no brightness leaves brightness alone. brightness/timeout null means the profile does not name it.
     */
    public static Map<String, Integer> settings(Integer brightness, boolean autoBright, Boolean rotate, Integer timeout) {
        Map<String, Integer> s = new LinkedHashMap<>();
        if (brightness != null) {
            s.put("screen_brightness_mode", autoBright ? 1 : 0);
            s.put("screen_brightness", Math.max(BRIGHT_MIN, Math.min(BRIGHT_MAX, brightness)));
        }
        if (rotate != null) s.put("accelerometer_rotation", rotate ? 1 : 0);
        if (timeout != null) s.put("screen_off_timeout", Math.max(TIMEOUT_MIN, timeout));
        return s;
    }

    /** the same plan as one helper command ("settings put system ..."), for Core */
    public static String shell(Map<String, Integer> settings) {
        StringBuilder b = new StringBuilder();
        for (Map.Entry<String, Integer> e : settings.entrySet())
            b.append("settings put system ").append(e.getKey().replaceAll("[^a-z_]", "")).append(' ').append(e.getValue()).append("; ");
        return b.toString();
    }

    /** the saved values put back as one helper command; a value that was not read stays as it is */
    public static String restoreShell(Map<String, Integer> saved) {
        StringBuilder b = new StringBuilder();
        for (String k : SAVED) if (saved.get(k) != null) b.append("settings put system ").append(k).append(' ').append(saved.get(k)).append("; ");
        return b.toString();
    }

    /**
     * Keep what is saved? savedFor is the game the saved values belong to ("" none). For the same game they stay (the
     * values on the screen now are the game's); for another game they are put back first, then saved again.
     */
    public static boolean keep(String savedFor, String pkg) { return savedFor != null && !savedFor.isEmpty() && savedFor.equals(pkg); }
}
