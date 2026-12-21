package meridian.front.gaming;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.GameScan;
import com.meridian.shell.GamingPhone;
import java.util.HashMap;
import java.util.Map;
import meridian.front.shell.ShellApp;

/** What Gaming adds to the shared shell: its phone bridge and the game list. */
public final class GamingShell implements ShellApp {
    public static final ShellApp APP = new GamingShell();

    /** Each Activity owns its own phone bridge; an old screen must never stop a newer screen's bridge. */
    static final class Session {
        final GamingPhone phone;
        Session(GamingPhone phone) { this.phone = phone; }
    }
    final Map<Activity, Session> sessions = new HashMap<Activity, Session>();

    Session session(Activity act) {
        synchronized (sessions) { return sessions.get(act); }
    }

    public void attach(Activity act, WebView web) {
        GamingPhone phone = new GamingPhone(act, web);
        web.addJavascriptInterface(phone, "MeridianPhone");
        web.addJavascriptInterface(new GameScan(act.getApplicationContext()), "MeridianGames");
        synchronized (sessions) { sessions.put(act, new Session(phone)); }
    }

    public void resume(Activity act, WebView web) {
        try { if (web != null) web.evaluateJavascript("window.__gamingResume&&window.__gamingResume()", null); }
        catch (RuntimeException e) { android.util.Log.w("front.gaming", "the WebView resume signal was unavailable", e); }
    }

    public void pause(Activity act, WebView web) {
        Session s = session(act);
        if (s != null) s.phone.pause();
    }

    public void destroy(Activity act, WebView web) {
        Session s;
        synchronized (sessions) { s = sessions.remove(act); }
        if (s == null) return;
        s.phone.stop();
    }

    public void activityResult(Activity act, int request, int result, Intent data) {
        Session s = session(act);
        if (s != null) s.phone.result(request, result, data);
    }

    public void permissions(Activity act, int request, String[] perms, int[] grants) { }
}
