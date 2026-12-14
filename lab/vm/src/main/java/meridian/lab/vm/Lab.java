package meridian.lab.vm;

import java.io.File;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The Android VM lab in one place: the guest's files in dir (downloaded and checked by Fetch, the Image by KernelImage),
 * the Machine that boots them and the Console it prints to. The Android side hands in the downloader and the hypervisor;
 * the page reads status() and the console, and presses prepare, start and stop.
 */
public final class Lab {
    private final File dir;
    private final Fetch.Opener opener;
    public final Console console = new Console();
    public final Machine machine;
    private boolean preparing;
    private String step = "", error = "";
    private long done, total;

    public Lab(File dir, Fetch.Opener opener, Machine.Hypervisor hv, Machine.Threads threads) {
        this.dir = dir; this.opener = opener; this.machine = new Machine(hv, console, threads);
    }

    /** true when the guest's files are all there (sizes only; prepare() checks the digests) */
    public boolean ready() {
        for (Guest.File f : Guest.FILES) { File x = new File(dir, f.name); if (!x.isFile() || x.length() != f.bytes) return false; }
        return new File(dir, Guest.IMAGE).isFile();
    }

    /** Downloads what is missing, checks every file's SHA-256 and unpacks the Image. Blocks; false when it already runs. */
    public boolean prepare() {
        synchronized (this) {
            if (preparing) return false;
            preparing = true; error = ""; done = 0; total = 0;
            for (Guest.File f : Guest.FILES) total += f.bytes;
        }
        try {
            long before = 0;
            for (Guest.File f : Guest.FILES) {
                final long base = before;
                set("Downloading and checking " + f.name, base);
                Fetch.fetch(opener, f, dir, (g, n) -> set("Downloading " + g.name, base + n));
                before += f.bytes;
                set("Checked " + f.name, before);
            }
            set("Unpacking the kernel Image", before);
            KernelImage.unpack(new File(dir, Guest.KERNEL.name), new File(dir, Guest.IMAGE));
            set("Ready: " + Guest.NAME, before);
            return true;
        } catch (IOException e) {
            synchronized (this) { error = Machine.text(e); }
            return true;
        } finally {
            synchronized (this) { preparing = false; }
        }
    }

    private synchronized void set(String s, long d) { step = s; done = d; }

    /** Why a VM cannot start now (the page shows it), or null when it can: AVF and its permissions first, then one VM at a
     *  time, then the prepared guest. */
    public String whyNot(Probe.State avf) {
        if (avf != Probe.State.READY) return avf.why;
        if (machine.busy()) return "A VM is already starting, running or stopping; stop it first.";
        synchronized (this) { if (preparing) return "The test guest is still downloading."; }
        if (!ready()) return "Download the test guest first (about 20 MB, from Alpine Linux).";
        return null;
    }

    /** The VM to boot from the prepared files. */
    public Machine.Spec spec() {
        return new Machine.Spec(Guest.NAME, new File(dir, Guest.IMAGE).getPath(), new File(dir, Guest.INITRD.name).getPath(), Guest.PARAMS, Guest.MEMORY_MIB);
    }

    public Map<String, Object> status() {
        Map<String, Object> m = new LinkedHashMap<>();
        Map<String, Object> g = new LinkedHashMap<>();
        synchronized (this) {
            g.put("name", Guest.NAME);
            g.put("ready", !preparing && ready());
            g.put("preparing", preparing);
            g.put("step", step);
            g.put("error", error);
            g.put("done", done);
            g.put("total", total == 0 ? Guest.KERNEL.bytes + Guest.INITRD.bytes : total);
            g.put("source", Guest.KERNEL.url.substring(0, Guest.KERNEL.url.lastIndexOf('/') + 1));
        }
        m.put("guest", g);
        m.put("vm", machine.status());
        return m;
    }
}
