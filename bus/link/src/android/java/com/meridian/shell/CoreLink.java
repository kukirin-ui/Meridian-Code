package com.meridian.shell;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import java.util.concurrent.ExecutorService;
import meridian.bus.link.BoundedCalls;

/** window.MeridianCoreLink, written in Java from the old Chat shell's smali (c, b(0, 1), d): is Core there, paired, running. */
public final class CoreLink {
    static final Uri STATE = Uri.parse("content://com.meridian.core.familyprefs/state");
    final Activity act;

    public CoreLink(Activity act) { this.act = act; }

    boolean core() { try { act.getPackageManager().getPackageInfo("com.meridian.core", 0); return true; } catch (Exception e) { return false; } }

    /** Core's pairing screen (or Core itself); whether Core is installed */
    @JavascriptInterface public boolean open() {
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent("com.meridian.core.ACTION_OPEN_PAIRING").setPackage("com.meridian.core").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception e) { try { Intent i = act.getPackageManager().getLaunchIntentForPackage("com.meridian.core"); if (i != null) act.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception x) { android.util.Log.w("bus.link", "the screen did not open", x); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }
        });
        return core();
    }

    @JavascriptInterface public boolean downloads() {
        act.runOnUiThread(() -> { try { act.startActivity(new Intent("android.intent.action.VIEW_DOWNLOADS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { android.util.Log.w("bus.link", "the screen did not open", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } });
        return true;
    }

    /** "missing", "installed", "paired" or "running" (asked of Core only when ask is true) */
    @JavascriptInterface public String state(boolean ask) {
        if (!core()) return "missing";
        if (!ask) return "installed";
        /* 200 ms, then the last one known: the page waits for this */
        String s = BoundedCalls.call(CORE, () -> last = asked(), 200, "", "");
        return s.isEmpty() ? last : s;
    }
    private static volatile String last = "running";   /* until Core said otherwise: a Core that only starts is no missing Core */
    private static final ExecutorService CORE = BoundedCalls.lane("core-link", 1, 1, 2);

    private String asked() {
        try (Cursor c = act.getContentResolver().query(STATE, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                if (c.getInt(1) == 1) return "running";
                if (c.getInt(0) == 1) return "paired";
            }
        } catch (Exception e) { android.util.Log.w("bus.link", "the row was not read", e); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return "installed";
    }
}
