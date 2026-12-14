package meridian.lab.vm;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * One VM's life, the same with AVF on the phone (AvfHypervisor) and with a fake in the tests: start boots it and pumps its
 * console and log into the Console, stop asks it to stop, and Android's callbacks (stopped, error) end it. A callback from a
 * VM that is no longer the current one changes nothing. AVF requires both captured streams to be read, or the VM blocks
 * when a pipe fills (VirtualMachine.getConsoleOutput, getLogOutput), so each has its own reader for the VM's lifetime.
 * The stop reasons and error codes are VirtualMachineCallback's (framework-virtualization).
 */
public final class Machine {
    /** What boots a VM. */
    public interface Hypervisor { Vm boot(Spec spec, Events events) throws Exception; }

    /** A booted VM. */
    public interface Vm {
        InputStream console() throws Exception;
        InputStream log() throws Exception;
        void stop() throws Exception;
    }

    /** What the hypervisor reports about a VM it booted. */
    public interface Events {
        void stopped(int reason);
        void error(int code, String message);
    }

    /** Hears every change of phase (the foreground service: its notification, and stopping itself when the VM ends). */
    public interface Watch { void phase(Phase p, String why); }

    /** Starts a reader for the VM's lifetime; throws (a RuntimeException with the reason) when it cannot. */
    public interface Threads { void start(String name, Runnable r); }

    /** What to boot. */
    public static final class Spec {
        public final String name, kernel, initrd;
        public final List<String> params;
        public final long memoryMib;
        public Spec(String name, String kernel, String initrd, List<String> params, long memoryMib) {
            this.name = name; this.kernel = kernel; this.initrd = initrd;
            this.params = Collections.unmodifiableList(new ArrayList<>(params)); this.memoryMib = memoryMib;
        }
    }

    public enum Phase { IDLE, STARTING, RUNNING, STOPPING, STOPPED, FAILED }

    private final Hypervisor hv;
    private final Console console;
    private final Threads threads;
    private Phase phase = Phase.IDLE;
    private String why = "";
    private Vm vm;
    private int gen;
    private volatile Watch watch;

    public Machine(Hypervisor hv, Console console, Threads threads) { this.hv = hv; this.console = console; this.threads = threads; }

    public synchronized Phase phase() { return phase; }

    public void watch(Watch w) { watch = w; }

    private void tell(Phase p, String reason) { Watch w = watch; if (w != null) w.phase(p, reason); }

    /** true when a VM is starting, running or stopping */
    public synchronized boolean busy() { return phase == Phase.STARTING || phase == Phase.RUNNING || phase == Phase.STOPPING; }

    /** Boots spec; false (and nothing done) when a VM is already starting, running or stopping. Blocks while AVF boots. */
    public boolean start(Spec spec) {
        final int my;
        synchronized (this) {
            if (busy()) return false;
            my = ++gen;
            phase = Phase.STARTING; why = ""; vm = null;
        }
        tell(Phase.STARTING, "");
        console.clear();
        console.note("Starting " + spec.name + ": " + spec.memoryMib + " MiB, kernel " + spec.kernel);
        Vm v;
        try {
            v = hv.boot(spec, new Events() {
                public void stopped(int reason) { ended(my, Phase.STOPPED, stopReason(reason)); }
                public void error(int code, String message) { ended(my, Phase.FAILED, errorText(code) + (message == null || message.isEmpty() ? "" : ": " + message)); }
            });
        } catch (Exception e) {
            ended(my, Phase.FAILED, "Android did not start the VM: " + text(e));
            return true;
        }
        synchronized (this) {
            if (gen != my || phase != Phase.STARTING) return true;   /* it already ended while booting */
            vm = v; phase = Phase.RUNNING;
        }
        tell(Phase.RUNNING, "");
        console.note("The VM is running; its console follows.");
        pump(my, "console", v, true);
        if (current(my)) pump(my, "log", v, false);
        return true;
    }

    /** Asks the running VM to stop; false when none runs. */
    public boolean stop() {
        Vm v; int my;
        synchronized (this) {
            if (phase != Phase.RUNNING || vm == null) return false;
            phase = Phase.STOPPING; v = vm; my = gen;
        }
        tell(Phase.STOPPING, "");
        console.note("Stopping the VM.");
        try { v.stop(); }
        catch (Exception e) { ended(my, Phase.FAILED, "Android did not stop the VM: " + text(e)); return true; }
        ended(my, Phase.STOPPED, "Stopped by you.");
        return true;
    }

    public synchronized Map<String, Object> status() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("phase", phase.name());
        m.put("why", why);
        return m;
    }

    private void ended(int my, Phase to, String reason) {
        synchronized (this) {
            if (gen != my || phase == Phase.STOPPED || phase == Phase.FAILED) return;
            phase = to; why = reason; vm = null;
        }
        console.note((to == Phase.FAILED ? "Failed: " : "Ended: ") + reason);
        tell(to, reason);
    }

    private void pump(final int my, final String tag, final Vm v, final boolean isConsole) {
        try {
            reader(my, tag, v, isConsole);
        } catch (RuntimeException refused) {
            /* AVF blocks a VM whose captured stream nobody reads, so a VM without its reader is stopped, not left to hang */
            ended(my, Phase.FAILED, "No reader for the VM's " + tag + ": " + text(refused));
            try { v.stop(); } catch (Exception ignored) { }
        }
    }

    private void reader(final int my, final String tag, final Vm v, final boolean isConsole) {
        threads.start("lab.vm." + tag, () -> {
            Console.Source src = console.source(tag);
            try (InputStream in = isConsole ? v.console() : v.log()) {
                if (in == null) return;
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) > 0) src.feed(buf, 0, n);
            } catch (Exception e) {
                if (current(my)) console.note("The VM's " + tag + " stream broke: " + text(e));
            } finally {
                src.end();
            }
        });
    }

    private synchronized boolean current(int my) { return gen == my && (phase == Phase.RUNNING || phase == Phase.STARTING); }

    static String text(Exception e) {
        String m = e.getMessage();
        return e.getClass().getSimpleName() + (m == null || m.isEmpty() ? "" : ": " + m);
    }

    /** VirtualMachineCallback.STOP_REASON_* in words */
    public static String stopReason(int r) {
        switch (r) {
            case -1: return "virtualizationservice died";
            case 0: return "an error in Android's VM infrastructure";
            case 1: return "the VM was killed";
            case 3: return "the guest shut down";
            case 4: return "the VM failed to start (crosvm did not accept the kernel, initrd or config)";
            case 5: return "the guest rebooted (a kernel panic reboots it: panic=-1)";
            case 6: return "the VM crashed";
            case 16: return "the VM hung up";
            default: return "stop reason " + r;
        }
    }

    /** VirtualMachineCallback.ERROR_* in words */
    public static String errorText(int code) {
        switch (code) {
            case 1: return "payload verification failed";
            case 2: return "the payload changed";
            case 3: return "invalid payload config";
            default: return "VM error " + code;
        }
    }
}
