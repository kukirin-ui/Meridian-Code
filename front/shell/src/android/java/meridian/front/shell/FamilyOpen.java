package meridian.front.shell;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;

/**
 * The system map's way to another Meridian app (window.MeridianApps, the same in all five): whether it is on the phone,
 * and opening it at one of its screens (meridian://open/&lt;what&gt;, taken there by Opener). Only the family's own packages.
 */
public final class FamilyOpen {
    private final Activity act;

    public FamilyOpen(Activity act) { this.act = act; }

    /** a family package and a screen's name, as Opener takes it */
    public static boolean allowed(String pkg, String what) {
        return pkg != null && pkg.matches("com\\.meridian\\.[a-z.]{1,40}") && what != null && what.matches("[a-z][a-z0-9-]{0,31}");
    }

    @JavascriptInterface public boolean installed(String pkg) {
        return allowed(pkg, "x") && act.getPackageManager().getLaunchIntentForPackage(pkg) != null;
    }

    /** "ok", or why not in words */
    @JavascriptInterface public String open(String pkg, String what) {
        if (!allowed(pkg, what)) return "This is not one of Meridian's apps.";
        Intent i = act.getPackageManager().getLaunchIntentForPackage(pkg);
        if (i == null) return "This app is not on the phone.";
        i.setAction(Intent.ACTION_VIEW).setData(Uri.parse("meridian://open/" + what)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        act.runOnUiThread(() -> {
            try { act.startActivity(i); } catch (Exception e) { android.util.Log.w("front.shell", "the app did not open", e); }
        });
        return "ok";
    }
}
