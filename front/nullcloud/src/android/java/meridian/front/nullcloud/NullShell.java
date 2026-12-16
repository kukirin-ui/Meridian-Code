package meridian.front.nullcloud;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.nullcloud.NcBridge;
import com.meridian.nullcloud.NcStudio;
import com.meridian.nullcloud.NullPhone;
import com.meridian.shell.MainActivity;
import meridian.front.shell.ShellApp;
import meridian.kernel.tasks.Tasks;

/** What NullCloud adds to the shared shell: its phone bridge, NC, and the studio. The page and the family link are the shell's. */
public final class NullShell implements ShellApp {
    public static final ShellApp APP = new NullShell();
    NcBridge bridge;
    NullPhone phone;
    /** the bridge's background work (kernel/tasks): the page fetches one page at a time and asks the model one question at
     *  a time (index.html awaits each), plus a stop and a shared PDF, so 4 at once with 16 waiting covers it with room */
    static final int BG_THREADS = 4, BG_LINE = 16;
    Tasks.Pool pool;

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        pool = Tasks.take("nullcloud.bridge", BG_THREADS, BG_LINE);   /* one holder per screen */
        bridge = new NcBridge(act, m.page, pool.executor());
        phone = new NullPhone(act, web, m.page);
        web.addJavascriptInterface(bridge, "NC");
        web.addJavascriptInterface(phone, "MeridianPhone");
        NcStudio.attach(web);
    }

    public void resume(Activity act, WebView web) { }
    public void pause(Activity act, WebView web) { }
    /** this screen lets go; the pool stops only when no screen holds it (a new screen may have started first). APP is
     *  one object for every screen, so each attach took one hold and each destroy gives one back on the same pool */
    public void destroy(Activity act, WebView web) {
        if (bridge != null) { bridge.close(); bridge = null; }
        phone = null;
        if (pool != null) { pool.release(); pool = null; }
    }
    public void activityResult(Activity act, int request, int result, Intent data) { NcBridge.onResult(act, request, result, data); }
    public void permissions(Activity act, int request, String[] perms, int[] grants) { NcBridge.onPerm(act, request, grants); }

    public void newIntent(Activity act, Intent intent) { if (phone != null) phone.deliverShare(); }
}
