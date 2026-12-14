package com.meridian.shell;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.webkit.JavascriptInterface;
import java.util.HashSet;
import java.util.List;

/**
 * window.MeridianGames (2.3.7): every app that has a launcher icon, with Android's own "this is a game" mark.
 * games() -> JSON [{pkg, label, game, sys}]. game = ApplicationInfo.category == CATEGORY_GAME or the old FLAG_IS_GAME.
 * Gaming adds known games from its own list on top, because many games do not set the category.
 * Moved from the old Gaming app's build-java. Not rewritten.
 */
public class GameScan {
    private final Context ctx;
    public GameScan(Context c) { ctx = c; }

    private static String js(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') b.append('\\').append(c);
            else if (c < 0x20) b.append(' ');
            else b.append(c);
        }
        return b.append('"').toString();
    }

    @JavascriptInterface
    public String games() {
        StringBuilder out = new StringBuilder("[");
        try {
            PackageManager pm = ctx.getPackageManager();
            Intent i = new Intent("android.intent.action.MAIN").addCategory("android.intent.category.LAUNCHER");
            List<ResolveInfo> list = pm.queryIntentActivities(i, 0);
            HashSet<String> seen = new HashSet<String>();
            String self = ctx.getApplicationInfo() != null ? ctx.getApplicationInfo().packageName : "";
            if (list != null) for (ResolveInfo r : list) {
                if (r == null || r.activityInfo == null) continue;
                ApplicationInfo a = r.activityInfo.applicationInfo;
                String pkg = r.activityInfo.packageName;
                if (pkg == null || seen.contains(pkg) || pkg.equals(self)) continue;
                seen.add(pkg);
                boolean game = false;
                if (a != null) {
                    if (Build.VERSION.SDK_INT >= 26 && a.category == ApplicationInfo.CATEGORY_GAME) game = true;
                    if ((a.flags & ApplicationInfo.FLAG_IS_GAME) != 0) game = true;
                }
                boolean sys = a != null && (a.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                CharSequence l = null;
                try { l = r.loadLabel(pm); } catch (Throwable t) { android.util.Log.w("front.gaming", "an app name was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
                if (out.length() > 1) out.append(',');
                out.append("{\"pkg\":").append(js(pkg)).append(",\"label\":").append(js(l == null ? pkg : l.toString()))
                   .append(",\"game\":").append(game).append(",\"sys\":").append(sys).append('}');
            }
        } catch (Throwable t) { android.util.Log.w("front.gaming", "an app name was not read", t); /* Log.w records the failure instead of dropping it. https://developer.android.com/reference/android/util/Log#w(java.lang.String,%20java.lang.String,%20java.lang.Throwable) */ }
        return out.append(']').toString();
    }
}
