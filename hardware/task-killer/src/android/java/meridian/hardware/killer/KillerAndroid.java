package meridian.hardware.killer;

import android.app.ActivityManager;
import android.app.AppOpsManager;
import android.app.WallpaperManager;
import android.app.admin.DevicePolicyManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import android.provider.Telephony;
import android.telecom.TelecomManager;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;

/**
 * The task killer's Android side, written in Java from the old Gaming app's smali (Y.b, Y.c, Y.d, Y.e and the Deck's
 * killApps, killTargets, killerList), same calls in the same order. Compiled with the app shell (it needs Android); the
 * rules are Killer's, tested on the JVM.
 */
public final class KillerAndroid {
    private final Context app;
    public KillerAndroid(Context c) { app = c.getApplicationContext(); }

    /** Y.b: the launcher apps, package -> label */
    static Map<String, String> launcher(PackageManager pm) {
        Map<String, String> m = new HashMap<>();
        Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        for (ResolveInfo r : pm.queryIntentActivities(i, 0)) {
            if (r.activityInfo == null) continue;
            String p = r.activityInfo.packageName; if (m.containsKey(p)) continue;
            CharSequence l = r.loadLabel(pm); m.put(p, l == null ? p : l.toString());
        }
        return m;
    }

    /** Y.c: what is never stopped: this app, home screens, keyboards, accessibility services, dialer, SMS, live wallpaper, device admins */
    Set<String> keep(PackageManager pm) {
        Set<String> s = new HashSet<>(); s.add(app.getPackageName());
        try { for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)) if (r.activityInfo != null) s.add(r.activityInfo.packageName); } catch (Exception ignored) { android.util.Log.w("hardware.task-killer", "the home apps were not listed", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try {
            InputMethodManager im = (InputMethodManager) app.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (im != null) for (InputMethodInfo x : im.getEnabledInputMethodList()) s.add(x.getPackageName());
            String d = Settings.Secure.getString(app.getContentResolver(), "default_input_method");
            if (d != null && !d.isEmpty()) { ComponentName c = ComponentName.unflattenFromString(d); if (c != null) s.add(c.getPackageName()); }
        } catch (Exception ignored) { /* The setting is absent; the default already in the variables stands. https://developer.android.com/reference/android/provider/Settings.Global#getInt(android.content.ContentResolver,%20java.lang.String) */ }
        try {
            String a = Settings.Secure.getString(app.getContentResolver(), "enabled_accessibility_services");
            if (a != null) for (String x : a.split(":")) { if (x == null || x.isEmpty()) continue; ComponentName c = ComponentName.unflattenFromString(x); if (c != null) s.add(c.getPackageName()); }
        } catch (Exception ignored) { /* The setting is absent; the default already in the variables stands. https://developer.android.com/reference/android/provider/Settings.Global#getInt(android.content.ContentResolver,%20java.lang.String) */ }
        try { TelecomManager t = (TelecomManager) app.getSystemService(Context.TELECOM_SERVICE); if (t != null && t.getDefaultDialerPackage() != null) s.add(t.getDefaultDialerPackage()); } catch (Exception ignored) { android.util.Log.w("hardware.task-killer", "the dialer was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try { String sms = Telephony.Sms.getDefaultSmsPackage(app); if (sms != null) s.add(sms); } catch (Exception ignored) { android.util.Log.w("hardware.task-killer", "an entry was not added", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try { WallpaperManager w = WallpaperManager.getInstance(app); if (w != null && w.getWallpaperInfo() != null) s.add(w.getWallpaperInfo().getPackageName()); } catch (Exception ignored) { android.util.Log.w("hardware.task-killer", "the package name was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        try {
            DevicePolicyManager d = (DevicePolicyManager) app.getSystemService(Context.DEVICE_POLICY_SERVICE);
            List<ComponentName> l = d == null ? null : d.getActiveAdmins();
            if (l != null) for (ComponentName c : l) s.add(c.getPackageName());
        } catch (Exception ignored) { android.util.Log.w("hardware.task-killer", "the package name was not read", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return s;
    }

    Integer flags(PackageManager pm, String p) { try { return pm.getApplicationInfo(p, 0).flags; } catch (Exception e) { return null; } }

    /** killTargets: the packages of the JSON array that may be stopped, as a JSON array */
    public String killTargets(String json) {
        PackageManager pm = app.getPackageManager(); List<String> asked = new ArrayList<>();
        try { JSONArray a = new JSONArray(json); for (int i = 0; i < a.length(); i++) asked.add(a.optString(i, "")); } catch (Exception e) { return "[]"; }
        return new JSONArray(Killer.targets(asked, keep(pm), p -> flags(pm, p))).toString();
    }

    /** killApps: stops them where Android still allows it (below 14) */
    @SuppressWarnings("deprecation")
    public String killApps(String json) {
        List<String> t = new ArrayList<>(); int requested = 0;
        try {
            JSONArray a = new JSONArray(killTargets(json)); for (int i = 0; i < a.length(); i++) t.add(a.getString(i));
            requested = new JSONArray(json).length();
        } catch (Exception e) { return Killer.killAnswer(0, List.of(), Build.VERSION.SDK_INT); }
        ActivityManager am = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE);
        if (am != null && Build.VERSION.SDK_INT < Killer.SDK_NO_KILL) for (String p : t) { try { am.killBackgroundProcesses(p); } catch (Exception ignored) { android.util.Log.w("hardware.task-killer", "a process was not stopped", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }
        return Killer.killAnswer(requested, t, Build.VERSION.SDK_INT);
    }

    /** killerList: the apps that may be stopped, most recently used first */
    public String killerList() {
        PackageManager pm = app.getPackageManager(); Map<String, String> launcher = launcher(pm); Set<String> keep = keep(pm);
        boolean usage;
        AppOpsManager ops = (AppOpsManager) app.getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) usage = false;
        else {
            int mode = Build.VERSION.SDK_INT >= 29 ? ops.unsafeCheckOpNoThrow("android:get_usage_stats", Process.myUid(), app.getPackageName())
                : ops.checkOpNoThrow("android:get_usage_stats", Process.myUid(), app.getPackageName());
            usage = mode == AppOpsManager.MODE_DEFAULT ? app.checkCallingOrSelfPermission("android.permission.PACKAGE_USAGE_STATS") == PackageManager.PERMISSION_GRANTED : mode == AppOpsManager.MODE_ALLOWED;
        }
        Map<String, Long> last = new HashMap<>(); String source;
        if (usage) { recent(last); source = "usage"; } else source = running(last) ? "processes" : "installed";
        if ("installed".equals(source)) for (String p : launcher.keySet()) last.put(p, 0L);
        return Killer.list(launcher, last, keep, p -> Killer.systemCore(flags(pm, p)), usage, source, Build.VERSION.SDK_INT);
    }

    /** Y.d: last use in the past 6 hours (21,600,000 ms), the latest of used, visible and foreground service */
    void recent(Map<String, Long> last) {
        UsageStatsManager u = (UsageStatsManager) app.getSystemService(Context.USAGE_STATS_SERVICE); if (u == null) return;
        long now = System.currentTimeMillis(), from = now - 21_600_000L;
        List<UsageStats> l = u.queryUsageStats(UsageStatsManager.INTERVAL_BEST, from, now); if (l == null) return;
        for (UsageStats s : l) {
            long t = s.getLastTimeUsed();
            if (Build.VERSION.SDK_INT >= 29) { t = Math.max(t, s.getLastTimeVisible()); t = Math.max(t, s.getLastTimeForegroundServiceUsed()); }
            if (t < from) continue;
            Long had = last.get(s.getPackageName()); if (had == null || t > had) last.put(s.getPackageName(), t);
        }
    }

    /** Y.e: the running processes' packages at 0 (this app left out); true when any was found */
    boolean running(Map<String, Long> last) {
        ActivityManager am = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE); if (am == null) return false;
        List<ActivityManager.RunningAppProcessInfo> l = am.getRunningAppProcesses(); if (l == null) return false;
        boolean any = false;
        for (ActivityManager.RunningAppProcessInfo r : l) { if (r.pkgList == null) continue; for (String p : r.pkgList) { if (p.equals(app.getPackageName())) continue; last.put(p, 0L); any = true; } }
        return any;
    }
}
