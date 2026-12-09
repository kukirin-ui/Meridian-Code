package meridian.front.gaming;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.CoreElevate;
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
        phone = new GamingPhone(act, web, new CoreElevate(act));
        web.addJavascriptInterface(phone, "MeridianPhone");
        web.addJavascriptInterface(new GameScan(act), "MeridianGames");
        web.addJavascriptInterface(phone.elevate, "MeridianElevate");
    }

    public void resume(Activity act, WebView web) { }
    public void pause(Activity act, WebView web) { }
    public void destroy(Activity act, WebView web) { if (phone != null) phone.stop(); }
    public void activityResult(Activity act, int request, int result, Intent data) { if (phone != null) phone.result(request, result, data); }
    public void permissions(Activity act, int request, String[] perms, int[] grants) { }
}
