package meridian.front.parallel;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.MainActivity;
import com.meridian.shell.ParallelPhone;
import java.util.HashMap;
import java.util.Map;
import meridian.front.shell.ShellApp;
import meridian.lab.vm.VmBridge;
import meridian.phone.files.FilesBridge;
import meridian.voice.ears.Ears;

/** What Parallel adds to the shared shell: its phone bridge and the Android VM lab's. The page and the family link are the shell's. */
public final class ParallelShell implements ShellApp {
    public static final ShellApp APP = new ParallelShell();

    /** Each Activity owns its own bridges; an old screen must never close a newer screen's bridge. */
    static final class Session {
        final ParallelPhone phone;
        final Ears ears;
        Session(ParallelPhone phone, Ears ears) {
            this.phone = phone;
            this.ears = ears;
        }
    }
    final Map<Activity, Session> sessions = new HashMap<Activity, Session>();

    Session session(Activity act) {
        synchronized (sessions) { return sessions.get(act); }
    }

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        Ears ears = new Ears(act, web);
        ParallelPhone phone = new ParallelPhone(act, web, m.termux, new FilesBridge(act, m.page, m.termux), ears);
        web.addJavascriptInterface(phone, "MeridianPhone");
        web.addJavascriptInterface(new VmBridge(act), "MeridianVm");   /* Labs › Android VM (lab/vm) */
        synchronized (sessions) { sessions.put(act, new Session(phone, ears)); }
    }

    public void resume(Activity act, WebView web) {
        Session s = session(act);
        if (s != null) s.ears.resumed();
    }

    public void pause(Activity act, WebView web) {
        Session s = session(act);
        if (s != null) { s.ears.paused(); s.phone.confirm().clear(); }
    }

    public void destroy(Activity act, WebView web) {
        Session s;
        synchronized (sessions) { s = sessions.remove(act); }
        if (s == null) return;
        s.phone.destroyed();
        s.ears.destroyed();
    }

    public void activityResult(Activity act, int request, int result, Intent data) {
        Session s = session(act);
        if (s != null) s.phone.result(request, result, data);
    }

    public void permissions(Activity act, int request, String[] perms, int[] grants) {
        Session s = session(act);
        if (s != null && request == Ears.PERMISSION_REQUEST) s.ears.permissionResult();
    }
}
