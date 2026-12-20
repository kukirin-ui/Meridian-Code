package meridian.front.parallel;

import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import com.meridian.shell.MainActivity;
import com.meridian.shell.ParallelPhone;
import meridian.front.shell.ShellApp;
import meridian.lab.vm.VmBridge;
import meridian.phone.files.FilesBridge;
import meridian.voice.ears.Ears;

/** What Parallel adds to the shared shell: its phone bridge and the Android VM lab's. The page and the family link are the shell's. */
public final class ParallelShell implements ShellApp {
    public static final ShellApp APP = new ParallelShell();
    ParallelPhone phone;
    Ears ears;

    public void attach(Activity act, WebView web) {
        MainActivity m = (MainActivity) act;
        ears = new Ears(act, web);
        phone = new ParallelPhone(act, web, m.termux, new FilesBridge(act, m.page, m.termux), ears);
        web.addJavascriptInterface(phone, "MeridianPhone");
        web.addJavascriptInterface(new VmBridge(act), "MeridianVm");   /* Labs › Android VM (lab/vm) */
    }

    public void resume(Activity act, WebView web) { if (ears != null) ears.resumed(); }
    public void pause(Activity act, WebView web) { if (ears != null) ears.paused(); if (phone != null) phone.confirm().clear(); }
    public void destroy(Activity act, WebView web) { if (phone != null) phone.destroyed(); if (ears != null) ears.destroyed(); }
    public void activityResult(Activity act, int request, int result, Intent data) { if (phone != null) phone.result(request, result, data); }
    public void permissions(Activity act, int request, String[] perms, int[] grants) { if (ears != null && request == Ears.PERMISSION_REQUEST) ears.permissionResult(); }
}
