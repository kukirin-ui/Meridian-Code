package meridian.lab.vm;

import android.content.Context;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import meridian.kernel.tasks.Tasks;

/**
 * The one Lab of Parallel's process, shared by the page's bridge (VmBridge) and the foreground service (VmService), so the
 * VM outlives the screen. Its files are in Parallel's own storage (files/vm/<guest>), where only Parallel and AVF, which
 * gets them as open files from Parallel, read them. Work that blocks (download, boot, stop) runs on one worker, in order;
 * AVF's callbacks on another, so a callback never waits behind a boot; the stream readers on a third.
 */
public final class VmLab {
    private VmLab() { }

    static final Tasks.Pool WORK = Tasks.pool("lab.vm.work", 1, 4);
    static final Tasks.Pool EVENTS = Tasks.pool("lab.vm.events", 1, 16);
    /** The readers of a VM's console and log, one each for the VM's lifetime; 8 at once and 8 waiting, so the readers of earlier VMs may still drain
     *  while the next VM starts (Machine runs one VM at a time), bounded like every pool (kernel/tasks rule 1). */
    static final Tasks.Pool STREAMS = Tasks.pool("lab.vm.streams", 8, 8);
    private static Lab lab;

    public static synchronized Lab get(Context c) {
        if (lab == null) {
            Context app = c.getApplicationContext();
            lab = new Lab(new File(app.getFilesDir(), "vm/" + Guest.NAME), VmLab::open, new AvfHypervisor(app, EVENTS.executor()), (name, r) -> {
                String refused = STREAMS.run(r);
                if (refused != null) throw new IllegalStateException(refused);
            });
        }
        return lab;
    }

    /** An https download: no redirect to another scheme (HttpURLConnection never follows one), 200 only. */
    static InputStream open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        if (!(c instanceof HttpsURLConnection)) { c.disconnect(); throw new IOException("not https: " + url); }
        c.setConnectTimeout(20_000);
        c.setReadTimeout(60_000);
        c.setInstanceFollowRedirects(true);
        int code = c.getResponseCode();
        if (code != HttpURLConnection.HTTP_OK) { c.disconnect(); throw new IOException(url + " answered HTTP " + code); }
        return c.getInputStream();
    }
}
