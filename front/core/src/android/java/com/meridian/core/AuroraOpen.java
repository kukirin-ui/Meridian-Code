package com.meridian.core;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/**
 * Opens Aurora's window where she lives: the first family app on this phone that carries her (Chat, Parallel, Gaming,
 * NullCloud, in that order), at meridian://open/aurora (front/shell Opener, the app's MeridianShortcut). Core's own page
 * has her settings, not her window, so without any of those apps Core opens its Aurora page. Reached from Core's
 * "Aurora" icon shortcut and the Aurora tile in Quick Settings (AuroraTile). A see-through screen that closes at once.
 */
public class AuroraOpen extends Activity {
    /** the apps that carry Aurora's window, in the order they are tried */
    static final String[] HOSTS = { "com.meridian.chat", "com.meridian.parallel", "com.meridian.shell.gaming", "com.meridian.nullcloud" };
    static final String LINK = "meridian://open/aurora";

    /** the first host that is installed, or null; installed says whether a package is on this phone */
    static String host(java.util.function.Predicate<String> installed) {
        for (String p : HOSTS) if (installed.test(p)) return p;
        return null;
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        String pkg = host(p -> { try { getPackageManager().getPackageInfo(p, 0); return true; } catch (Exception e) { return false; } });
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(LINK)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (pkg != null) i.setClassName(pkg, "com.meridian.shell.MainActivity");
        else i.setClass(this, CoreActivity.class);
        try { startActivity(i); }
        catch (Exception e) { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(LINK)).setClass(this, CoreActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { android.util.Log.w("front.core", "the screen did not open", ignored); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ } }
        finish();
        overridePendingTransition(0, 0);
    }
}
