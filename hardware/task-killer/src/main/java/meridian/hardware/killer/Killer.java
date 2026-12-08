package meridian.hardware.killer;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import meridian.kernel.json.Json;

/**
 * Gaming's task killer, its rules: written in Java from the old Gaming app's smali (com/meridian/shell/Y.smali, the
 * killApps, killTargets and killerList methods of MainActivity$Deck.smali, and the sort in X.smali), behaviour kept.
 * The Android calls (PackageManager, UsageStats, ActivityManager) are in src/android (KillerAndroid), which hands this
 * class what it read.
 *   targets: of the packages asked, at most 80, each a valid package name, once, never a kept one (this app, the home
 *            screen, keyboards, accessibility services, the dialer, SMS, live wallpaper, device admins), never a protected
 *            one (PROTECTED), never a system app that was not updated, and only installed ones.
 *   list:    the launcher apps that may be stopped, most recently used first, then by name; at most 80.
 *   kill:    Android's killBackgroundProcesses, only below Android 14 (SDK 34): from 14 on it is not called, and the
 *            answer says so (asked 0). On the owner's S26 (Android 16) the old killer therefore stopped nothing.
 */
public final class Killer {
    private Killer() { }

    public static final int MAX = 80, SDK_NO_KILL = 34;
    static final Pattern PACKAGE = Pattern.compile("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+$");
    /** never stopped: Termux (the models), Shizuku, Google Play services, the phone, Bluetooth, NFC, system UI (prefixes) */
    public static final String[] PROTECTED = { "com.termux", "moe.shizuku", "rikka.shizuku", "com.google.android.gms", "com.google.android.gsf",
        "com.android.providers.", "com.android.phone", "com.android.server", "com.android.bluetooth", "com.android.nfc", "com.android.systemui" };

    /** Y.a: "android" itself or a protected prefix */
    public static boolean isProtected(String pkg) {
        if ("android".equals(pkg)) return true;
        for (String p : PROTECTED) if (pkg.startsWith(p)) return true;
        return false;
    }

    /** Y.g: a system app that was not updated (ApplicationInfo flags: FLAG_SYSTEM 0x1 without FLAG_UPDATED_SYSTEM_APP 0x80); not found counts as system */
    public static boolean systemCore(Integer flags) {
        if (flags == null) return true;
        return (flags & 0x1) != 0 && (flags & 0x80) == 0;
    }

    /** Y.h: the packages of asked that may be stopped. keep: Y.c's set; flags: a package's ApplicationInfo flags, null when not installed */
    public static List<String> targets(List<String> asked, Set<String> keep, java.util.function.Function<String, Integer> flags) {
        List<String> out = new ArrayList<>(); Set<String> seen = new LinkedHashSet<>();
        for (int i = 0; i < asked.size() && i < MAX; i++) {
            String p = asked.get(i) == null ? "" : asked.get(i);
            if (!PACKAGE.matcher(p).matches() || !seen.add(p)) continue;
            if (keep.contains(p) || isProtected(p)) continue;
            Integer f = flags.apply(p);
            if (systemCore(f)) continue;            // also: not installed (the old getApplicationInfo threw: left out)
            out.add(p);
        }
        return out;
    }

    /** killApps' answer: how many were asked to stop, how many of the request were skipped, the Android version */
    public static String killAnswer(int requested, List<String> targets, int sdk) {
        int asked = sdk < SDK_NO_KILL ? targets.size() : 0, skipped = Math.max(0, requested - targets.size());
        return "{\"asked\":" + asked + ",\"skipped\":" + skipped + ",\"sdk\":" + sdk + "}";
    }

    /**
     * killerList's answer. launcher: package -> label (Y.b); last: package -> last use in ms (Y.d from usage stats, or 0
     * for running processes, Y.e; or every launcher app at 0 when neither was readable: source "installed").
     */
    public static String list(Map<String, String> launcher, Map<String, Long> last, Set<String> keep, Predicate<String> systemCore, boolean usage, String source, int sdk) {
        List<String> apps = new ArrayList<>();
        for (String p : last.keySet()) if (launcher.containsKey(p) && !keep.contains(p) && !isProtected(p) && !systemCore.test(p)) apps.add(p);
        Collections.sort(apps, (a, b) -> { int c = Long.compare(last.get(b), last.get(a)); return c != 0 ? c : launcher.get(a).compareToIgnoreCase(launcher.get(b)); });
        List<Object> arr = new ArrayList<>();
        for (int i = 0; i < apps.size() && i < MAX; i++) {
            Map<String, Object> o = new java.util.LinkedHashMap<>(); String p = apps.get(i);
            o.put("pkg", p); o.put("label", launcher.get(p)); o.put("last", (double) last.get(p)); arr.add(o);
        }
        Map<String, Object> r = new java.util.LinkedHashMap<>(); r.put("usage", usage); r.put("source", source); r.put("sdk", (double) sdk); r.put("apps", arr);
        return Json.json(r);
    }
}
