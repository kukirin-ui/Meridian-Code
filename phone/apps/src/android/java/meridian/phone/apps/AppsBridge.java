package meridian.phone.apps;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import meridian.front.shell.Links;

/**
 * The page's app calls, written in Java from the old Chat shell's smali (Deck.appInstalled, open, openApp,
 * openDeviceSettings; the runnables U, O, T).
 */
public final class AppsBridge {
    final Activity act;

    public AppsBridge(Activity act) { this.act = act; }

    public boolean appInstalled(String pkg) {
        if (pkg == null || pkg.length() == 0) return false;
        try { act.getPackageManager().getPackageInfo(pkg, 0); return true; } catch (Exception e) { return false; }
    }

    /**
     * Shared open used by every app (MeridianPhone.open). Authoritative scheme policy: only http and https.
     * Rejected URLs (other schemes, missing, malformed, relative) produce a controlled no-op: no Intent is launched.
     * Host allowlisting is not performed here.
     */
    public void open(String url) {
        if (!Links.allowsHttpOrHttps(url)) return;
        final String u = url.trim();
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { }
        });
    }

    public interface AppLaunchCallback { void complete(boolean launched, String reason); }

    /** Fire-and-forget compatibility path retained for existing family apps. */
    public void openApp(final String pkg) { openApp(pkg, null); }

    /** Gaming can observe the actual startActivity result instead of treating a swallowed exception as success. */
    public void openApp(final String pkg, final AppLaunchCallback callback) {
        if (pkg == null || pkg.length() == 0) {
            if (callback != null) callback.complete(false, "No package was supplied.");
            return;
        }
        act.runOnUiThread(() -> {
            try {
                Intent i = act.getPackageManager().getLaunchIntentForPackage(pkg);
                if (i == null) {
                    if (callback != null) callback.complete(false, "Android has no launch activity for " + pkg + ".");
                    return;
                }
                act.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                if (callback != null) callback.complete(true, "");
            } catch (Exception e) {
                if (callback != null) callback.complete(false, e.getClass().getSimpleName() + ": " + String.valueOf(e.getMessage()));
            }
        });
    }

    /** a family app opened at one of its screens (meridian://open/<what>, front/shell Opener): only Meridian's own apps */
    public void openScreen(final String pkg, final String what) {
        if (pkg == null || !pkg.startsWith("com.meridian.") || what == null || !what.matches("[a-z][a-z0-9-]{0,31}")) return;
        act.runOnUiThread(() -> {
            try {
                Intent i = act.getPackageManager().getLaunchIntentForPackage(pkg);
                if (i != null) act.startActivity(i.setAction(Intent.ACTION_VIEW).setData(Uri.parse("meridian://open/" + what)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Exception e) { }
        });
    }

    /** "developer": the developer options; anything else: Android's settings (also when the first cannot open) */
    public void openDeviceSettings(String which) {
        final String a = "developer".equals(which) ? "android.settings.APPLICATION_DEVELOPMENT_SETTINGS" : "android.settings.SETTINGS";
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent(a).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception e) { try { act.startActivity(new Intent("android.settings.SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception x) { } }
        });
    }
}
