package meridian.front.nullcloud;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.nullcloud.NcBridge;
import com.meridian.nullcloud.NcStudio;
import com.meridian.nullcloud.NullPhone;
import com.meridian.shell.MainActivity;
import java.util.HashMap;
import java.util.Map;
import meridian.front.shell.ShellApp;
import meridian.kernel.tasks.Tasks;

/** What NullCloud adds to the shared shell: its phone bridge, NC, and the studio. The page and the family link are the shell's. */
public final class NullShell implements ShellApp {
    public static final ShellApp APP = new NullShell();

    /** Each Activity owns its own bridge and pool hold; an old screen must never close a newer screen's bridge. */
    static final class Session {
        final NcBridge bridge;
        final NullPhone phone;
        final Tasks.Pool pool;
        Session(NcBridge bridge, NullPhone phone, Tasks.Pool pool) {
            this.bridge = bridge;
            this.phone = phone;
            this.pool = pool;
        }
    }
    final Map<Activity, Session> sessions = new HashMap<Activity, Session>();

    /** The page fetches one page at a time and asks the model one question at a time, plus a stop and a shared PDF. */
    static final int BG_THREADS = 4, BG_LINE = 16;

    Session session(Activity act) {
        synchronized (sessions) { return sessions.get(act); }
    }

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        Tasks.Pool pool = Tasks.take("nullcloud.bridge", BG_THREADS, BG_LINE);
        NcBridge bridge = null;
        try {
            bridge = new NcBridge(act, m.page, pool);
            NullPhone phone = new NullPhone(act, web, m.page, bridge);
            web.addJavascriptInterface(bridge, "NC");
            web.addJavascriptInterface(phone, "MeridianPhone");
            NcStudio.attach(web);
            synchronized (sessions) { sessions.put(act, new Session(bridge, phone, pool)); }
        } catch (RuntimeException e) {
            if (bridge != null) bridge.close();
            pool.release();
            throw e;
        }
    }

    public void resume(Activity act, WebView web) { }
    public void pause(Activity act, WebView web) {
        Session s = session(act);
        if (s != null && s.bridge.confirm() != null) s.bridge.confirm().clear();
    }

    public void destroy(Activity act, WebView web) {
        Session s;
        synchronized (sessions) { s = sessions.remove(act); }
        if (s == null) return;
        s.bridge.close();
        s.pool.release();
    }

    public void activityResult(Activity act, int request, int result, Intent data) {
        Session s = session(act);
        if (s != null) s.bridge.onResult(act, request, result, data);
    }

    public void permissions(Activity act, int request, String[] perms, int[] grants) {
        Session s = session(act);
        if (s != null) s.bridge.onPerm(act, request, grants);
    }

    public void newIntent(Activity act, Intent intent) {
        Session s = session(act);
        if (s != null) s.phone.deliverShare();
    }
}
