package meridian.lab.vm;

import android.content.Context;
import android.content.Intent;
import android.webkit.JavascriptInterface;
import java.util.LinkedHashMap;
import java.util.Map;
import meridian.kernel.json.Json;

/**
 * window.MeridianVm, Parallel's Labs › Android VM tab. Narrow methods only, each answering JSON, as Android's guidance for
 * WebView bridges asks (https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges): the
 * page reads what AVF and the Lab say, and asks to download the pinned guest, start it or stop it. It cannot name a file,
 * a URL, a kernel or a command. The two permissions are asked from Core by the page (MeridianExec.op("vm.grant")).
 */
public final class VmBridge {
    private final Context app;

    public VmBridge(Context c) { this.app = c.getApplicationContext(); }

    /** {state, ready, unsupported, why, sdk, feature, ...}: Probe's report for this phone. */
    @JavascriptInterface public String probe() { return Json.json(Probe.report(AvfProbe.read(app))); }

    /** {guest: {...}, vm: {phase, why}} */
    @JavascriptInterface public String status() { return Json.json(VmLab.get(app).status()); }

    /** The console from line since: {next, missed, lines: [{n, src, text}]}; at most 400 lines a call. */
    @JavascriptInterface public String console(double since) { return Json.json(VmLab.get(app).console.since((long) Math.max(0, since), 400)); }

    /** Downloads and checks the guest on the Lab's worker; {ok} or {ok: false, why}. Progress is in status(). */
    @JavascriptInterface public String prepare() {
        Lab lab = VmLab.get(app);
        if (lab.machine.busy()) return answer(false, "Stop the VM before downloading its guest again.");
        String refused = VmLab.WORK.run(lab::prepare);
        return refused == null ? answer(true, "") : answer(false, refused);
    }

    /** Boots the guest in VmService, so it outlives this screen; {ok} or {ok: false, why}. */
    @JavascriptInterface public String start() {
        Lab lab = VmLab.get(app);
        String why = lab.whyNot(Probe.decide(AvfProbe.read(app)));
        if (why != null) return answer(false, why);
        app.startForegroundService(new Intent(app, VmService.class).setAction(VmService.START));
        return answer(true, "");
    }

    /** Asks the running VM to stop; {ok} or {ok: false, why}. */
    @JavascriptInterface public String stop() {
        if (VmLab.get(app).machine.phase() != Machine.Phase.RUNNING) return answer(false, "No VM is running.");
        app.startService(new Intent(app, VmService.class).setAction(VmService.STOP));
        return answer(true, "");
    }

    private static String answer(boolean ok, String why) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", ok);
        if (!ok) m.put("why", why);
        return Json.json(m);
    }
}
