package meridian.lab.vm;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.system.virtualmachine.VirtualMachineManager;

/**
 * Reads Probe's facts on this phone. android.system.virtualmachine is a system API that is not in the SDK: Parallel compiles
 * against the AVF stubs (io.freund.adrian.android.virtualmachine:avf-stubs, compile only) and uses the phone's own classes.
 * Below API 34 the class is not touched at all. If Android refuses the API to a normal app (a LinkageError for a hidden
 * class or method, or a SecurityException), that is reported as API_BLOCKED with Android's own words, not as a crash.
 */
public final class AvfProbe {
    private AvfProbe() { }

    public static Probe.Facts read(Context c) {
        int sdk = Build.VERSION.SDK_INT;
        PackageManager pm = c.getPackageManager();
        boolean feature = pm.hasSystemFeature(Probe.FEATURE);
        boolean manage = c.checkSelfPermission(Probe.MANAGE) == PackageManager.PERMISSION_GRANTED;
        boolean custom = c.checkSelfPermission(Probe.CUSTOM) == PackageManager.PERMISSION_GRANTED;
        if (sdk < Probe.MIN_SDK || !feature) return new Probe.Facts(sdk, feature, false, null, 0, manage, custom);
        try {
            VirtualMachineManager vmm = manager(c);
            return new Probe.Facts(sdk, true, vmm != null, null, vmm == null ? 0 : vmm.getCapabilities(), manage, custom);
        } catch (LinkageError | SecurityException e) {
            return new Probe.Facts(sdk, true, false, e.getClass().getSimpleName() + ": " + e.getMessage(), 0, manage, custom);
        }
    }

    /** The manager from the application context: the Terminal app does the same (b/359439878, Runner.create). */
    static VirtualMachineManager manager(Context c) {
        return c.getApplicationContext().getSystemService(VirtualMachineManager.class);
    }
}
