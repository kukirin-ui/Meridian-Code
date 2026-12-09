package meridian.front.nullcloud;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.nullcloud.NcBridge;
import com.meridian.nullcloud.NcStudio;
import com.meridian.nullcloud.NullPhone;
import com.meridian.shell.MainActivity;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import meridian.front.shell.ShellApp;

/** What NullCloud adds to the shared shell: its phone bridge, NC, and the studio. The page and the family link are the shell's. */
public final class NullShell implements ShellApp {
    public static final ShellApp APP = new NullShell();
    NcBridge bridge;
    NullPhone phone;
    ExecutorService pool;

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        pool = Executors.newCachedThreadPool();
        bridge = new NcBridge(act, m.page, pool);
        phone = new NullPhone(act, web, m.page);
        web.addJavascriptInterface(bridge, "NC");
        web.addJavascriptInterface(phone, "MeridianPhone");
        NcStudio.attach(web);
    }

    public void resume(Activity act, WebView web) { }
    public void pause(Activity act, WebView web) { }
    public void destroy(Activity act, WebView web) { if (pool != null) pool.shutdownNow(); }
    public void activityResult(Activity act, int request, int result, Intent data) { NcBridge.onResult(act, request, result, data); }
    public void permissions(Activity act, int request, String[] perms, int[] grants) { NcBridge.onPerm(act, request, grants); }

    public void newIntent(Activity act, Intent intent) { if (phone != null) phone.deliverShare(); }
}
