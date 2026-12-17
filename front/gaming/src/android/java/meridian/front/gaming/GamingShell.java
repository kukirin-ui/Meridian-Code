package meridian.front.gaming;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.GameScan;
import com.meridian.shell.GamingPhone;
import com.meridian.shell.MainActivity;
import meridian.front.shell.ShellApp;

/** What Gaming adds to the shared shell: its phone bridge and the game list. */
public final class GamingShell implements ShellApp {
    public static final ShellApp APP = new GamingShell();
    GamingPhone phone;

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        phone = new GamingPhone(act, web);
        web.addJavascriptInterface(phone, "MeridianPhone");
        web.addJavascriptInterface(new GameScan(act), "MeridianGames");
    }

    public void resume(Activity act, WebView web) {
        try { if (web != null) web.evaluateJavascript("window.__gamingResume&&window.__gamingResume()", null); }
        catch (RuntimeException e) { android.util.Log.w("front.gaming", "the WebView resume signal was unavailable", e); }
    }
    public void pause(Activity act, WebView web) { if (phone != null) phone.pause(); }
    public void destroy(Activity act, WebView web) { if (phone != null) phone.stop(); }
    public void activityResult(Activity act, int request, int result, Intent data) { if (phone != null) phone.result(request, result, data); }
    public void permissions(Activity act, int request, String[] perms, int[] grants) { }
}
