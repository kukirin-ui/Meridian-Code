package meridian.lab.vm;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Whether this phone can run Parallel's Android VM, and the one thing that stands in the way when it cannot. The Android side
 * (AvfProbe) reads the facts; this class decides, so the decision is the same on the phone and in the tests.
 * <ul>
 * <li>AVF's Java API exists from API 34 (Android 14); a device has it when getSystemService(VirtualMachineManager.class) is
 *     not null, and getCapabilities() says protected (1) and non-protected (2) VMs: framework-virtualization README,
 *     https://android.googlesource.com/platform/packages/modules/Virtualization/+/refs/heads/main/libs/framework-virtualization/README.md</li>
 * <li>The feature android.software.virtualization_framework: AVF's features_com.android.virt.xml (build/apex/permissions).</li>
 * <li>MANAGE_VIRTUAL_MACHINE and USE_CUSTOM_VIRTUAL_MACHINE are not given to a sideloaded app; pm grant gives them "for
 *     development purposes" (the same README).</li>
 * <li>virtualizationservice is "disabled" and has "interface aidl" in its init file (build/apex/virtualizationservice.rc.base),
 *     so init starts it only when a client asks for it: "stopped" before the first VM is normal, not a fault.</li>
 * </ul>
 */
public final class Probe {
    private Probe() { }

    /** The first API level with android.system.virtualmachine. */
    public static final int MIN_SDK = 34;
    /** VirtualMachineManager.CAPABILITY_PROTECTED_VM and CAPABILITY_NON_PROTECTED_VM. */
    public static final int CAPABILITY_PROTECTED_VM = 1, CAPABILITY_NON_PROTECTED_VM = 2;
    public static final String FEATURE = "android.software.virtualization_framework";
    public static final String MANAGE = "android.permission.MANAGE_VIRTUAL_MACHINE";
    public static final String CUSTOM = "android.permission.USE_CUSTOM_VIRTUAL_MACHINE";

    /** From the first fact that stops a VM to ready; each one but READY says this phone cannot run it yet. */
    public enum State {
        OLD_ANDROID("Android 14 or newer is needed; this phone has an older Android, so it has no virtual machine API."),
        NO_FEATURE("This phone does not declare android.software.virtualization_framework: it has no virtual machines (AVF) for apps."),
        NO_MANAGER("Android gave no VirtualMachineManager: AVF is not on this phone."),
        API_BLOCKED("Android refused the virtual machine API to Parallel: "),
        NO_NON_PROTECTED("The hypervisor runs only protected VMs; the Android VM lab needs a non-protected VM."),
        NEEDS_GRANT("AVF is here. Parallel still needs its two permissions: tap Allow, and Meridian Core grants them after you confirm."),
        READY("AVF is here and Parallel may run a virtual machine.");

        public final String why;
        State(String why) { this.why = why; }
        /** true for every state in which this phone cannot run a VM at all, whatever is granted */
        public boolean unsupported() { return this != NEEDS_GRANT && this != READY; }
    }

    /** What the phone said. apiError is the exception Android threw when Parallel reached the API (null when none). */
    public static final class Facts {
        public final int sdk;
        public final boolean feature, manager;
        public final String apiError;
        public final int capabilities;
        public final boolean manage, custom;

        public Facts(int sdk, boolean feature, boolean manager, String apiError, int capabilities, boolean manage, boolean custom) {
            this.sdk = sdk; this.feature = feature; this.manager = manager; this.apiError = apiError;
            this.capabilities = capabilities; this.manage = manage; this.custom = custom;
        }
    }

    public static State decide(Facts f) {
        if (f.sdk < MIN_SDK) return State.OLD_ANDROID;
        if (!f.feature) return State.NO_FEATURE;
        if (f.apiError != null) return State.API_BLOCKED;
        if (!f.manager) return State.NO_MANAGER;
        if ((f.capabilities & CAPABILITY_NON_PROTECTED_VM) == 0) return State.NO_NON_PROTECTED;
        if (!f.manage || !f.custom) return State.NEEDS_GRANT;
        return State.READY;
    }

    /** The page's card: the state, why, and every fact it came from. */
    public static Map<String, Object> report(Facts f) {
        State s = decide(f);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("state", s.name());
        m.put("ready", s == State.READY);
        m.put("unsupported", s.unsupported());
        m.put("why", s == State.API_BLOCKED ? s.why + f.apiError : s.why);
        m.put("sdk", f.sdk);
        m.put("feature", f.feature);
        m.put("manager", f.manager);
        m.put("protectedVm", (f.capabilities & CAPABILITY_PROTECTED_VM) != 0);
        m.put("nonProtectedVm", (f.capabilities & CAPABILITY_NON_PROTECTED_VM) != 0);
        m.put("manageGranted", f.manage);
        m.put("customGranted", f.custom);
        m.put("service", "virtualizationservice starts when a VM is asked for (init: disabled, interface aidl); stopped before that is normal");
        return m;
    }
}
